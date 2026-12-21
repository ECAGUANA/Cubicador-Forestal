# Diseño técnico — Gestor de respaldos y restauración PWA V2

**Estado:** propuesta de diseño para revisión; no implementada ni aprobada para producción  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2  
**Rama objetivo:** `feature/pwa-v2-motor-matematico`  
**Documentos relacionados:**  
- `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md`
- `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md`
- `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` (Anexo A1)
- `MODELO_DATOS_Y_MIGRACION_PWA_V2.md`

**Restricciones:** no modificar `main), motor matemático, `index.html), datos locales ni ejecutar restauraciones reales durante esta fase documental. Android queda fuera del alcance.

---

## 1. Objetivo

Definir un sistema de respaldo y restauración que permita obtener una copia completa, verificable, portable y recuperable de los datos de la PWA, sin depender exclusivamente del almacenamiento del navegador.

El componente debe:
- producir respaldos identificables y versionados;
- preservar los datos originales y su procedencia;
- detectar archivos alterados, truncados, incompatibles o estructuralmente inválidos;
- comprobar integridad antes de restaurar;
- restaurar primero en un entorno temporal y validar antes de cualquier activación;
- distinguir claramente entre archivo generado, archivo descargado, copia externa conservada y restauración realmente probada;
- evitar reemplazos parciales de datos productivos.

Un archivo JSON descargado no es por sí mismo prueba de que exista un respaldo externo recuperable.

## 2. Principios obligatorios

1. **Respaldo no destructivo:** generar una copia no modifica ni elimina registros de IndexedDB.
2. **Cobertura explícita:** cada backup declara exactamente qué modelo, stores, versión y alcance contiene.
3. **Integridad verificable:** incluir hash criptográfico del contenido canónico y validar antes de procesar.
4. **Autodescripción:** incluir manifiesto con identidad, versión, fechas, origen, conteos y algoritmo de canonicalización.
5. **Compatibilidad explícita:** no restaurar automáticamente un formato desconocido o futuro.
6. **Validación previa:** validar estructura, tipos, claves, referencias e invariantes antes de activar.
7. **Restauración aislada:** cargar y probar en una base temporal distinta de la productiva.
8. **Activación controlada:** la restauración productiva requiere paso final explícito y autorizado.
9. **Legado preservado:** los backups V1 y V2 tienen perfiles distintos; no reinterpretar silenciosamente uno como otro.
10. **No confundir hashes:** SHA-256 detecta cambios respecto del manifiesto, pero no demuestra quién creó el archivo ni que sea auténtico si atacante puede reemplazar archivo y hash.
11. **No usar localStorage como almacén de backup:** el archivo exportado y conservado externamente es la copia de recuperación.
12. **No alterar matemática:** los snapshots de cálculos se respaldan tal como están almacenados; no recalcular ni redondear durante backup/restauración.

## 3. Alcance del backup

### 3.1 Backup V1 legado

Debe poder preservar el objeto legado completo tal como se encuentra en la fuente:
- store `state`, clave `main`;
- objeto completo `state`, incluyendo `buyers`, `prices`, `sales`, `species`, `version) y campos adicionales desconocidos;
- metadatos de origen disponibles;
- identificación de instalación/base cuando pueda obtenerse sin inventar datos.

No normalizar, completar, corregir ni eliminar propiedades desconocidas. La estructura puede variar entre instalaciones y versiones; el backup V1 se trata como snapshot opaco más un perfilado no destructivo.

### 3.2 Backup V2

El backup V2 incluye todos los stores de datos operativos y técnicos que sean necesarios para reconstruir el estado:
- `meta`;
- `species`;
- `buyers`;
- `pieces`;
- `calculations`;
- `inventoryOperations`;
- `inventoryEntries`;
- `salesOrders`;
- `salesOrderLines`;
- `auditEvents`;
- `commandReceipts`;
- `migrationRuns`;
- `migrationBatches`;
- `migrationRecords`;
- `migrationIssues`;
- `legacyState` (keyPath físico `key`; cada registro debe tener `key === snapshotId`);
- `meta`, que incluye `dataGeneration`, maintenance, fencing y recoveryEpoch;
- store legado `state), si sigue presente.

La lista exacta se deriva del Registro Canónico v0.3 y del esquema estructural aprobado para la versión. En `V2_FULL`, todos los stores canónicos obligatorios de esa versión deben estar presentes incluso vacíos; los cuatro stores de evidencia de migración se incluyen cuando existen y no se purgan por COMMITTED. `meta` debe capturarse en el mismo snapshot consistente que el resto. El manifiesto registra versión de esquema y `dataGeneration` capturada.

### 3.3 Stores excluidos

Solo podrán excluirse caches reconstruibles, datos de interfaz o temporales si se documenta:
- nombre del store;
- motivo de exclusión;
- posibilidad y mecanismo de reconstrucción;
- versión del formato en que aplica.

No excluir `auditEvents), movimientos, recibos idempotentes o datos históricos por considerarlos auxiliares.

## 4. Formato de archivo propuesto

Formato lógico: JSON UTF-8, con envoltura versionada. Extensión sugerida: `.cfbackup.json`.

Estructura conceptual:

```json
{
  "format": "CUBICADOR_FORESTAL_BACKUP",
  "formatVersion": 1,
  "backupId": "uuid",
  "backupType": "V1_LEGACY | V2_FULL",
  "createdAt": "ISO-8601-UTC",
  "source": {
    "application": "Cubicador Forestal PWA",
    "databaseName": "CubicadorForestalDB",
    "databaseVersion": 2,
    "schemaId": "PWA_V2",
    "installationId": "uuid-or-null"
  },
  "scope": {
    "storesIncluded": [],
    "storesExcluded": [],
    "complete": true
  },
  "canonicalization": {
    "algorithm": "CF_CANONICAL_JSON",
    "version": 1,
    "encoding": "UTF-8"
  },
  "counts": {},
  "payload": {},
  "integrity": {
    "algorithm": "SHA-256",
    "digest": "hex"
  }
}
```

Este bloque es ilustrativo, no el esquema final. El hash debe calcularse sobre una representación definida que excluya el propio campo `integrity.digest` para evitar autorreferencia. El manifiesto final deberá fijar de manera inequívoca los bytes exactos o el contenido canónico que se hashea.

### 4.1 Campos obligatorios del manifiesto

- `format), `formatVersion), `backupId), `backupType);
- `createdAt) en UTC ISO 8601;
- aplicación, nombre y versión de base;
- `schemaId) y versión de esquema cuando aplique;
- `installationId) o null si la fuente no lo tenía;
- lista de stores incluidos y excluidos;
- indicador `complete);
- conteos por store;
- algoritmo/versión de canonicalización;
- algoritmo y digest de integridad;
- para V1, ubicación lógica de la fuente y perfil de estructura detectado, sin modificar payload.

### 4.2 Contenido de backup V2

Cada store se representa con una colección de registros. La representación debe preservar:
- claves y valores exactos;
- null frente a campo ausente;
- cadenas, unidades, decimales y snapshots sin normalización;
- IDs y relaciones;
- propiedades futuras/desconocidas admitidas por el formato.

Si aparecen tipos JavaScript no representables directamente en JSON (por ejemplo, Blob, Date, ArrayBuffer, TypedArray), el formato deberá definir codificación tipada explícita. No convertirlos a cadenas ambiguas.

## 5. Canonicalización y SHA-256

La canonicalización debe ser un contrato compartido con el gestor de transacciones/idempotencia cuando este calcule `payloadFingerprint`, pero no necesariamente el mismo perfil de datos.

Requisitos:
1. orden determinista de claves de objeto;
2. reglas precisas para arrays (conservar orden cuando sea semántico; ordenar solo stores por clave primaria según regla definida);
3. representación inequívoca de strings y escapes UTF-8;
4. distinción entre null, campo ausente y tipos especiales;
5. tratamiento exacto de números y valores racionales serializados como strings;
6. rechazo de valores no soportados, no conversión silenciosa;
7. versión de canonicalización registrada en manifiesto.

El hash SHA-256 se calcula con una API criptográfica soportada, por ejemplo Web Crypto, fuera de una transacción IndexedDB de larga duración. Si el navegador no ofrece capacidad compatible, el backup no puede etiquetarse como íntegro/verificado mediante un fallback débil.

**Límite de seguridad:** un hash sin firma o clave protegida prueba consistencia interna frente a alteraciones accidentales posteriores al cálculo, pero no autentica el origen frente a un atacante que pueda modificar tanto payload como digest.

## 6. Consistencia del snapshot

Un backup V2 no debe mezclar estados de distintos instantes.

Estrategia propuesta:
1. solicitar al coordinador que suspenda el inicio de nuevos comandos mutantes;
2. esperar a que comandos en curso terminen o aborten;
3. ejecutar lectura consistente de todos los stores requeridos, idealmente en una transacción readonly común si el navegador y volumen lo permiten;
4. extraer los registros a memoria/stream sin mantener transacción abierta durante canonicalización/hash o descarga;
5. reanudar comandos después de capturar el snapshot;
6. construir manifiesto, conteos y digest sobre el snapshot capturado;
7. ofrecer el archivo generado.

Si el tamaño impide mantener una transacción readonly única, diseñar un mecanismo de snapshot por generación:
- cada escritura confirmada actualiza un marcador de generación dentro de su misma transacción;
- capturar generación inicial/final;
- leer por lotes con control de cambios;
- si la generación cambia durante captura, descartar snapshot y reintentar;
- no declarar consistencia si no se puede demostrar que todos los stores pertenecen a la misma generación.

**Pendiente de decisión:** volumen esperado de datos y estrategia de lectura consistente por navegador. No afirmar que exportar store por store en transacciones independientes produce snapshot atómico.

## 7. Flujo de generación

1. Comprobar compatibilidad y estado de la base.
2. Identificar si el origen es V1 o V2.
3. Determinar perfil completo de stores obligatorios.
4. Suspender nuevos comandos mutantes mediante el coordinador.
5. Capturar snapshot consistente.
6. Liberar transacciones/conexiones de lectura.
7. Validar tipos básicos, claves y conteos.
8. Canonicalizar contenido conforme a versión declarada.
9. Calcular SHA-256.
10. Construir archivo final y volver a parsearlo desde los bytes generados.
11. Verificar de nuevo digest y conteos del archivo final.
12. Generar nombre de archivo único con tipo, fecha y backupId.
13. Ofrecer descarga.
14. Registrar evento técnico de backup generado, sin afirmar que el usuario lo guardó fuera del navegador.
15. Reanudar comandos mutantes.

La descarga fallida no debe borrar el snapshot ni cambiar los datos de la base. La generación de un backup no es una transacción de negocio.

## 8. Niveles de garantía y estados

La interfaz debe distinguir:

| Estado | Significado |
|---|---|
| `SNAPSHOT_CAPTURED` | Datos capturados de forma consistente. |
| `FILE_GENERATED` | Archivo generado y parseado/verificado localmente. |
| `DOWNLOAD_OFFERED` | El navegador recibió la instrucción de descarga. |
| `EXTERNAL_COPY_CONFIRMED` | El usuario confirmó que conservó una copia externa; no es verificación técnica. |
| `EXTERNAL_COPY_REOPENED` | El archivo externo fue seleccionado/reabierto y pasó validación de formato/hash. |
| `RESTORE_TEST_PASSED` | Se restauró en una base temporal y pasó conciliaciones. |

No saltar automáticamente de `DOWNLOAD_OFFERED` a `EXTERNAL_COPY_REOPENED). Una confirmación del usuario no equivale a evidencia técnica de relectura.

El sistema debe mostrar fecha, tipo, versión y nivel de garantía del último backup conocido. No presentar una fecha de generación como prueba de que el archivo todavía existe.

## 9. Validación de archivo antes de restaurar

Antes de escribir en cualquier base:
1. limitar tamaño máximo aceptado y detectar truncamiento;
2. parsear UTF-8/JSON;
3. validar `format), `formatVersion), `backupType);
4. comprobar presencia de manifiesto y campos obligatorios;
5. validar algoritmo y versión de canonicalización soportados;
6. recalcular digest y comparar en tiempo constante cuando sea pertinente;
7. verificar conteos por store;
8. validar esquema de cada registro;
9. validar unicidad de claves primarias;
10. validar índices únicos previstos;
11. validar referencias entre stores;
12. validar invariantes de negocio (por ejemplo, Calculation pertenece a Piece; InventoryEntry referencia operación y pieza);
13. verificar compatibilidad con versión destino y plan de transformación explícito;
14. generar informe de validación con errores y advertencias.

No corregir el archivo automáticamente. No ignorar campos desconocidos críticos. No aceptar un backup incompleto como V2_FULL.

### 9.1 Resultado de validación

```text
BackupValidation
- valid: boolean
- backupId
- backupType
- formatVersion
- sourceSchemaVersion
- targetCompatibility
- digestValid
- countsValid
- primaryKeysValid
- uniqueIndexesValid
- referencesValid
- domainInvariantsValid
- unsupportedFields[]
- errors[]
- warnings[]
```

## 10. Restauración temporal

La restauración de prueba debe usar una base aislada con nombre temporal único, por ejemplo `CubicadorForestalDB_RESTORE_TEST_<uuid>`.

Flujo:
1. Validar archivo completamente en memoria.
2. Crear base temporal con el esquema correspondiente.
3. Insertar registros por lotes con transacciones acotadas.
4. Validar conteos, claves, índices, referencias e invariantes después de cargar.
5. Ejecutar consultas representativas y conciliaciones del dominio.
6. Cerrar la base temporal.
7. Registrar resultado, fecha, backupId, versión de navegador y evidencias.
8. Eliminar la base temporal solo después de confirmar que no es la base productiva y que el test terminó; si falla, conservarla opcionalmente para diagnóstico.

No usar una restauración temporal como sustituto de prueba de operación funcional completa, pero sí como requisito mínimo de recuperabilidad.

## 11. Restauración productiva

La restauración sobre la base activa es una operación de alto riesgo y no debe ser una función de “importar JSON” que sobrescribe estado.

### 11.1 Condiciones previas

- backup validado;
- compatibilidad de esquema confirmada;
- restauración temporal aprobada;
- backup actual de la base destino generado y descargado;
- copia externa actual identificada;
- todas las pestañas cerradas o coordinadas;
- aplicación en modo mantenimiento, sin comandos mutantes;
- autorización explícita del usuario para reemplazar la base.

### 11.2 Estrategia

No sobrescribir stores productivos uno por uno dejando una mezcla si ocurre un fallo.

Diseñar una sustitución por base temporal/nombre alternativo cuando sea compatible con la arquitectura; si IndexedDB no permite intercambio atómico de nombres, diseñar protocolo de reemplazo con:
- snapshot de seguridad;
- staging aislado;
- validación final;
- ventana de mantenimiento;
- cambio de referencia de base o activación mediante marcador, si la aplicación puede soportarlo;
- recuperación probada ante interrupción en cada paso.

No se decide aquí si se usará base paralela, stores staging o reconstrucción de base. Esa decisión requiere prototipo de IndexedDB y coordinación con el gestor de base de datos/migración.

### 11.3 Prohibiciones

- No reemplazar productivo antes de validar backup.
- No mezclar registros V1 y V2 sin conversión versionada.
- No borrar el store `state` legado.
- No declarar restauración exitosa solo porque la importación terminó sin excepción.
- No eliminar backup de seguridad ni staging hasta verificar el resultado.
- No ejecutar restauración productiva automáticamente al abrir un archivo.

## 12. Compatibilidad V1/V2

- `V1_LEGACY` se restaura como snapshot legado en una base compatible con V1 o en un entorno de inspección; no se convierte automáticamente a V2.
- `V2_FULL` se restaura únicamente si el esquema de destino es compatible o existe un transformador de versión explícito, auditado y probado.
- Un backup de versión futura se rechaza como `UNSUPPORTED_FUTURE_FORMAT`.
- Un backup anterior requiere un adaptador de formato identificado y versionado.
- La restauración no debe recalcular volúmenes, PT, precios ni importes históricos.
- Las transformaciones estructurales preservan payload original y generan informe de diferencias.

## 13. Errores y códigos normalizados

| Código | Significado |
|---|---|
| `BACKUP_SOURCE_UNAVAILABLE` | No se pudo leer la base fuente. |
| `BACKUP_INCONSISTENT_SNAPSHOT` | No se pudo demostrar consistencia del snapshot. |
| `BACKUP_UNSUPPORTED_TYPE` | Tipo de backup no soportado. |
| `BACKUP_SERIALIZATION_FAILED` | Datos no representables por el formato actual. |
| `BACKUP_DIGEST_MISMATCH` | Hash no coincide. |
| `BACKUP_TRUNCATED_OR_INVALID` | Archivo truncado o JSON inválido. |
| `BACKUP_SCHEMA_INVALID` | Estructura o tipos inválidos. |
| `BACKUP_DUPLICATE_PRIMARY_KEY` | Claves primarias duplicadas. |
| `BACKUP_REFERENCE_INVALID` | Referencias huérfanas o inconsistentes. |
| `BACKUP_INCOMPLETE_SCOPE` | Faltan stores obligatorios. |
| `BACKUP_UNSUPPORTED_FUTURE_FORMAT` | Formato/versión futura no soportada. |
| `RESTORE_STAGING_FAILED` | Falló la carga temporal. |
| `RESTORE_RECONCILIATION_FAILED` | No pasó conciliación posterior. |
| `RESTORE_TARGET_UNSAFE` | Destino productivo no cumple precondiciones. |
| `RESTORE_INTERRUPTED` | Restauración interrumpida; requiere recuperación. |
| `RESTORE_REQUIRES_CONFIRMATION` | Falta autorización explícita. |

Los errores deben incluir etapa, backupId cuando exista y detalle técnico sin exponer innecesariamente datos personales.

## 14. Contratos de API propuestos

| Método | Función |
|---|---|
| `createBackup({ type, consistencyPolicy })` | Captura snapshot y produce archivo/manifiesto. |
| `validateBackup(file)` | Valida formato, digest, estructura y referencias sin escribir datos. |
| `inspectBackup(file)` | Devuelve resumen de versión, conteos, origen y compatibilidad. |
| `restoreToTemporaryDatabase(file)` | Restaura en base aislada y ejecuta controles. |
| `verifyExternalCopy(file)` | Reabre el archivo seleccionado y valida integridad; no prueba permanencia futura. |
| `getBackupStatus()` | Devuelve último estado de garantía conocido. |
| `requestProductionRestore(file, confirmation)` | Solicita flujo de restauración productiva; no ejecuta sin autorización. |

Los métodos son conceptuales. No exponer `replaceAllStores`, `clearDatabase` o `restoreDirectly` a componentes de UI.

## 15. Pruebas de aceptación

| ID | Escenario | Resultado exigido |
|---|---|---|
| BK-01 | Crear backup V1 | Snapshot completo de state/main sin alterar origen. |
| BK-02 | Crear backup V2 | Todos los stores obligatorios incluidos y conteos declarados. |
| BK-03 | Store obligatorio vacío | Se incluye con conteo cero, no se omite. |
| BK-04 | Store desconocido no clasificado | Backup no se etiqueta FULL hasta resolver inclusión/exclusión. |
| BK-05 | Alterar un byte del archivo | Digest mismatch. |
| BK-06 | Truncar archivo | Rechazo antes de escribir datos. |
| BK-07 | Cambiar payload y recalcular hash sin firma | Se reconoce límite: integridad válida no prueba autenticidad. |
| BK-08 | Formato futuro | Rechazo sin modificación de base. |
| BK-09 | Conteo del manifiesto incorrecto | Rechazo. |
| BK-10 | Clave primaria duplicada | Rechazo. |
| BK-11 | Referencia huérfana | Rechazo o informe de excepción según perfil; nunca activación silenciosa. |
| BK-12 | Campo/tipo no soportado | Rechazo explícito; no conversión ambigua. |
| BK-13 | Snapshot durante escrituras concurrentes | Snapshot consistente o fallo/reintento; nunca mezcla no detectada. |
| BK-14 | Descarga no confirmada | Estado DOWNLOAD_OFFERED, no EXTERNAL_COPY_REOPENED. |
| BK-15 | Reabrir archivo externo | Digest, conteos y manifiesto validados. |
| BK-16 | Restauración temporal completa | Conteos, referencias e invariantes pasan. |
| BK-17 | Fallo durante carga temporal | Productivo intacto; staging identificable. |
| BK-18 | Restaurar backup V1 | No conversión automática a V2. |
| BK-19 | Restaurar backup V2 compatible | Carga temporal y conciliación correctas. |
| BK-20 | Backup actual de destino no existe | Restauración productiva bloqueada. |
| BK-21 | Dos pestañas escribiendo durante backup | Coordinación suspende comandos o snapshot demuestra consistencia. |
| BK-22 | Error de cuota al crear backup temporal | No modifica datos fuente ni declara éxito. |
| BK-23 | Restauración interrumpida en cada etapa | Recuperación segura y productivo no queda mezclado. |
| BK-24 | Intento de restauración productiva sin confirmación | RESTORE_REQUIRES_CONFIRMATION. |
| BK-25 | Verificación de backup no altera motor | Cálculos y snapshots conservan bytes/valores lógicos originales. |

Las pruebas deben ejecutarse en navegadores objetivo con bases sintéticas y copias anonimizadas. Las pruebas de restauración deben incluir interrupción en cada fase y lectura posterior de la base productiva.

## 16. Decisiones pendientes

1. Definir formalmente el formato JSON final y si se necesita empaquetado/compresión para archivos grandes.
2. Aprobar canonicalización compartida y su versión; coordinar con fingerprint de comandos.
3. Establecer límite de tamaño, memoria disponible y estrategia streaming por navegador.
4. Definir snapshot consistente: transacción readonly única o generación/versionado con reintento.
5. Propagar el catálogo RCS v0.3, definir stores obligatorios por versión y probar snapshot consistente que incluya `meta`, `commandReceipts`, evidencia de migración y snapshots legacy.
6. Definir política de backups automáticos/manuales, frecuencia y retención; no asumir almacenamiento remoto.
7. Determinar cómo se identifica técnicamente una copia externa reabierta sin afirmar permanencia.
8. Prototipar restauración productiva segura en IndexedDB y elegir base paralela o protocolo de staging.
9. Definir política de archivos grandes y cuotas del dispositivo.
10. Definir si se requiere firma digital además de SHA-256 para autenticidad/procedencia.
11. Definir perfil de backup para instalaciones V1 con datos en localStorage y/o IndexedDB divergentes.
12. Definir política de inclusión de recibos idempotentes y datos temporales de migración en backups durante migración incompleta.

## 17. Criterio de salida y autorización

El diseño estará listo para aprobación cuando:
- formato y canonicalización estén formalizados;
- inventario de stores obligatorios esté cerrado;
- consistencia del snapshot esté demostrada;
- restauración temporal funcione con backups V1 y V2 de prueba;
- estrategia de restauración productiva esté probada sin reemplazo parcial;
- todas las pruebas BK-01 a BK-25 estén definidas y ejecutables;
- se documente qué evidencia permite afirmar que existe una copia externa recuperable.

**Este documento no autoriza código, exportación de datos reales, restauración productiva, migración, cambios en `main) ni modificación del motor matemático.** La implementación y cualquier restauración real requieren aprobación expresa posterior.

## 18. Registro de cambios

- Diseño inicial del gestor de respaldos y restauración.
- Se distinguen backup V1 legado y backup V2 completo.
- Se especifican manifiesto, canonicalización, SHA-256, consistencia del snapshot y niveles de garantía.
- Se exige restauración temporal y validación antes de cualquier activación productiva.
- Se añaden 25 pruebas de aceptación.
