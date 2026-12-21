# Enmienda A4 — Contrato propuesto de recuperación y fencing
**Cubicador Forestal PWA V2**

**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Estado:** BORRADOR PARA REVISIÓN INDEPENDIENTE — NO APROBADO  
**Rama:** `feature/pwa-v2-motor-matematico`  
**Base documental:** A3, propuesta de cierre AUD-A3-01/AUD-A3-02 y auditoría independiente de dicha propuesta.  
**Alcance:** exclusivamente PWA V2. Android queda fuera.

---

## 0. Decisión del responsable incorporada

Se acepta la **Opción A para PC-01**:

> Se acepta como riesgo residual que un shell V1 ya desplegado pueda escribir en su copia local `localStorage.cubicador_state` después del fencing de IndexedDB. La arquitectura no afirmará que esa escritura es prevenible. Exigirá detección posterior, preservación de ambas fuentes, cuarentena y bloqueo de operaciones hasta una resolución explícita.

Esta aceptación no equivale a aceptar pérdida de datos, sobrescritura automática ni uso de localStorage como fuente operativa alternativa. Tampoco autoriza migración, restauración o activación productiva.

## 1. Propósito y dictamen de partida

Esta enmienda propone reemplazar los contratos insuficientes identificados en la propuesta de cierre de AUD-A3-01 y AUD-A3-02. Atiende principalmente PC-01 a PC-19 y prepara la propagación posterior de AUD-A3-03 a AUD-A3-06.

La auditoría independiente fue estática. Por tanto, los contratos aquí descritos son propuestas que requieren revisión y prototipos; no son garantías ya demostradas.

**Estado de los hallazgos al emitir este borrador:**

- AUD-A3-01: ABIERTO.
- AUD-A3-02: ABIERTO.
- PC-01 a PC-19: pendientes de corrección y verificación según corresponda.
- AUD-A3-03 a AUD-A3-06: continúan abiertos.

## 2. Jerarquía y límites normativos

Si se aprueba, esta enmienda complementará la Especificación Técnica A1/A2/A3. No modifica por sí sola el Registro Canónico de stores ni aprueba implementación.

Orden de autoridad propuesto:

1. Especificación Técnica de Integridad y Migración, incluida A4 aprobada.
2. Registro Canónico de Stores para catálogo físico del dominio.
3. Diseños técnicos subordinados.
4. Informes de auditoría y propuestas de trabajo.

La base `CubicadorForestalControl` mantiene un esquema propio y separado del catálogo de stores de dominio. No se agregará como si fuera una base de dominio al Registro Canónico.

No se permite:
- modificar `main`, el motor matemático, `index.html`, `sw.js` ni datos productivos en esta fase;
- ejecutar migraciones o restauraciones productivas;
- declarar pruebas ejecutadas si solo están diseñadas;
- reconstruir `COMMITTED` por inferencia;
- habilitar escrituras con selector ausente, corrupto, ambiguo o no verificado;
- descartar, sobrescribir o fusionar automáticamente copias divergentes de localStorage.

## 3. PC-01 — Divergencia de localStorage: detección y cuarentena

### 3.1 Garantía declarada

La garantía alcanzable para shells V1 ya desplegados es **detección y cuarentena posterior**, no prevención absoluta de escrituras en localStorage.

La barrera estructural de IndexedDB protege la base autoritativa frente al shell V1 que abre explícitamente la versión 1. No impide que ese shell use su fallback localStorage después de recibir un error de apertura.

### 3.2 Línea base

Antes de declarar elegible una instalación para el fencing:

1. Leer la clave exacta `localStorage.cubicador_state`, distinguiendo entre inexistente, presente vacío, parseable y no parseable.
2. Preservar el valor original íntegro, sin normalizarlo ni reescribirlo.
3. Calcular una huella sobre los bytes/caracteres exactos disponibles y registrar algoritmo, longitud y presencia. La canonicalización semántica podrá usarse como evidencia adicional, nunca como sustituto de conservar el valor original.
4. Registrar la línea base, instante, build puente, `installationId`, identificador de instalación y fase de protocolo en el registro de control.
5. Repetir la captura al completar el fencing estructural. La diferencia entre ambas capturas se trata como incidente que debe investigarse; no se presume inocua.

Si localStorage no puede leerse o preservarse, la instalación queda en modo de diagnóstico/recuperación y no es elegible para activación.

### 3.3 Detección posterior

El puente/V2 debe comparar la copia actual con la línea base, como mínimo:

- al arrancar;
- al recuperar foco o visibilidad;
- en `pageshow`, incluido retorno desde bfcache;
- ante evento `storage` recibido desde otro contexto;
- antes de habilitar cada comando mutante;
- después de detectar incompatibilidad, error de apertura o actualización de shell.

El evento `storage` es solo una señal auxiliar: no se dispara en el mismo contexto que realiza la escritura. Por ello, la detección no puede depender exclusivamente de ese evento.

Si la huella actual difiere de la línea base después del fence, registrar `DIVERGENT_LOCAL_COPY`. Si no se puede determinar el orden temporal con certeza, tratarlo igualmente como divergencia.

### 3.4 Cuarentena

Al detectar `DIVERGENT_LOCAL_COPY`:

1. bloquear inmediatamente todos los comandos mutantes;
2. no cargar esa copia como estado operativo;
3. preservar el valor localStorage íntegro como evidencia de solo lectura;
4. preservar también la base IndexedDB autoritativa y sus manifiestos;
5. registrar huellas, longitudes, timestamps diagnósticos, build observado y método de detección;
6. mostrar al usuario que existen dos fuentes distintas y que ninguna será sobrescrita automáticamente;
7. exigir un procedimiento explícito de conciliación con vista comparativa y decisión registrada;
8. mantener el bloqueo hasta completar validación y resolución.

La resolución no puede consistir en «usar la más reciente» basándose solo en timestamps del dispositivo. El usuario podrá exportar ambas evidencias. La adopción de datos desde localStorage requerirá un proceso de importación/conciliación separado, validado y auditable; no se autoriza como parte automática del fencing.

Estados mínimos propuestos:
- `LOCAL_COPY_BASELINED`
- `LOCAL_COPY_UNCHANGED`
- `DIVERGENT_LOCAL_COPY`
- `LOCAL_COPY_QUARANTINED`
- `LOCAL_COPY_RESOLUTION_REQUIRED`
- `LOCAL_COPY_RESOLVED_PRESERVED`

### 3.5 Límite de garantía

Un shell V1 que ya está ejecutándose puede escribir en localStorage sin consultar al puente. No se afirma que V2 pueda impedir esa escritura retroactivamente. La garantía exigible es que la siguiente ejecución compatible detecte la diferencia antes de permitir nuevas mutaciones y preserve ambas fuentes.

Si no se puede ejecutar el detector, no se habilitan escrituras. La disponibilidad no prevalece sobre la integridad.

## 4. PC-02 — Registro de control y recuperación de raíz de confianza

### 4.1 Registro único

La base de control mantiene un único registro autoritativo por instalación, con historial embebido o estructura versionada dentro del esquema de control. Campos mínimos propuestos:

- `installationId`;
- `controlRevision`: contador monotónico, incrementado en cada cambio confirmado del registro;
- `recoveryEpoch`: época monotónica de recuperación, no restaurada desde snapshots antiguos;
- `activationId`;
- `activationState`;
- `activeDatabaseName`;
- `activeSchemaId` y `activeSchemaVersion`;
- `dataGeneration` esperada;
- `fencingToken` de activación;
- `activationHistory[]`;
- `lastRecoveryPackageId`, cuando aplique;
- `integrityStatus`.

Cada actualización compara la revisión esperada y escribe la nueva revisión en una transacción única de la base de control. Una lectura A→B→A no puede pasar inadvertida por simple igualdad de campos.

### 4.2 Bootstrap sin control

El sistema no interpretará automáticamente «control ausente» como «instalación V1».

Solo puede inicializarse como `LEGACY_ACTIVE` cuando todas estas condiciones se cumplan:

1. existe la base legado conocida;
2. su estructura y registro `state/main` son legibles;
3. no existe evidencia de fencing en la fuente;
4. no existe evidencia verificable de dominio V2, activación previa o recuperación interrumpida;
5. la matriz de fuentes A1 confirma que no hay una copia localStorage divergente o única sin preservar.

Si alguna condición es falsa, desconocida o no comprobable, el arranque entra en `RECOVERY_REQUIRED_READ_ONLY`. No se adivina una base activa ni se habilitan escrituras.

La enumeración de bases mediante `indexedDB.databases()` puede aportar evidencia solo cuando el navegador la soporte y su resultado sea fiable; su ausencia no se interpreta como prueba de que no existen otras bases.

### 4.3 Control corrupto o ilegible

- Un registro inválido, hash inconsistente o esquema desconocido nunca se trata como control inexistente de una instalación nueva.
- No se elimina automáticamente `CubicadorForestalControl`.
- No se borra ni recrea la base de control para «probar» si era legado.
- Se entra en recuperación de solo lectura, se preservan las bases detectables y se solicita un paquete de recuperación o un procedimiento de reparación expresamente aprobado.
- Si la base de control puede abrirse pero su registro es inválido, la reparación debe escribir un nuevo registro de recuperación en la base de nombre fijo mediante una transacción controlada, conservando evidencia del registro inválido.
- Si la base no puede abrirse o la estructura está dañada, no se promete recuperación automática. La aplicación permanece bloqueada y requiere diagnóstico/exportación compatible o procedimiento manual documentado.

### 4.4 Control temporal

Una base temporal puede usarse para validar un paquete restaurado. Nunca se presenta como reemplazo por renombrado del control real: IndexedDB no ofrece renombrado de bases.

La adopción final se realiza mediante una escritura controlada del registro autoritativo en `CubicadorForestalControl`, sin ventana en la que la aplicación pueda interpretar la ausencia temporal del control como `LEGACY_ACTIVE`. Si no puede demostrarse esa propiedad, la operación no se ejecuta.

## 5. PC-04 y PC-11 — Captura, revisiones, tokens y restauración de meta

### 5.1 Separación de tokens

No comparar entre sí tokens con semánticas distintas:

- `control.fencingToken`: identifica la activación/época de selección según el contrato de control.
- `domain.meta.nextFencingToken` y token de mantenimiento: secuencia monotónica del dominio para exclusiones de mantenimiento.
- `controlRevision`: secuencia monotónica de cambios del registro de control.
- `dataGeneration`: secuencia monotónica de cambios de datos cubiertos por snapshot.

La verificación de backup compara cada valor contra su propia línea base y semántica. No exige igualdad artificial entre token de control y token de mantenimiento del dominio.

### 5.2 Backup consistente

1. Leer control y registrar `controlRevision`, `activationId`, base seleccionada, estado y generación esperada.
2. Adquirir en el dominio un mantenimiento `BACKUP_SNAPSHOT` con lease corto y token propio.
3. Rechazar nuevos comandos mutantes dentro de la transacción que comprueba `meta`.
4. Capturar todos los stores del dominio en una transacción de lectura coherente, incluyendo el `meta` con mantenimiento activo.
5. Capturar control en lectura y volver a leer control al final.
6. Verificar que `controlRevision`, `activationId`, selector, identidad y generación esperada no cambiaron.
7. Liberar el mantenimiento del dominio en una transacción durable tan pronto como termine la captura coherente. La serialización, canonicalización, hashing y descarga se realizan después sobre el snapshot inmutable capturado.
8. Si hay crash antes de liberar, el lease de backup puede expirar y recuperarse automáticamente mediante aborto seguro, siempre que se verifique que el mantenimiento era exclusivamente `BACKUP_SNAPSHOT` y que no hay snapshot productivo parcialmente aplicado.

El backup no puede dejar la instalación bloqueada indefinidamente. La recuperación automática del lease no se extiende a `MIGRATION`, `RESTORE` ni `REPAIR`.

### 5.3 Adaptación versionada al restaurar

El snapshot conserva exactamente la evidencia capturada. La restauración crea una copia de trabajo y aplica una adaptación versionada y auditable a `meta`:

- compara primero el contenido original restaurado con el manifiesto;
- conserva el `dataGeneration` de datos como evidencia de origen;
- limpia el mantenimiento de backup heredado en la copia restaurada;
- genera un `recoveryEpoch` nuevo obtenido del control de destino, nunca del snapshot antiguo;
- emite nuevos tokens de mantenimiento desde la secuencia restaurada/controlada según el contrato;
- registra `restoredFromPackageId`, `restoreAttemptId` y la transformación aplicada;
- no altera el archivo ni snapshot original.

La regla de si la adaptación incrementa `dataGeneration` debe distinguir escrituras de metadatos de recuperación de cambios de datos de negocio. El contrato del Registro debe declarar explícitamente qué operaciones incrementan la generación. No se puede cambiar la regla implícitamente.

RCS-07 permanece ABIERTA hasta que el Registro Canónico incorpore esta regla y pase auditoría.

## 6. PC-03 y PC-16 — Perfiles y estados permitidos de backup

Los nombres y contratos de perfiles se deben armonizar con el Registro Canónico. No se crean perfiles normativos nuevos sin actualizar el Registro.

Matriz propuesta:

| Estado de activación | Perfil permitido | Contenido mínimo | Restaurable |
|---|---|---|---|
| `LEGACY_ACTIVE` | `V1_LEGACY` | fuente legado completa y evidencia de fuentes alternativas | Según validación V1 |
| `PREPARED` / `QUIESCING` | `MIGRATION_RECOVERY` | fuente y staging/destino parcial, manifiestos y estado de migración | Solo por procedimiento de recuperación |
| `SOURCE_FENCED` / `SELECTOR_SWITCHED` / `VERIFYING_TARGET` | `MIGRATION_RECOVERY` | fuente retirada + destino + control + manifiestos | Solo por procedimiento de recuperación |
| `COMMITTED` estable | `V2_FULL` | control + dominio activo + manifiestos | Sí, sujeto a activación por restauración |
| Cualquier estado ambiguo/corrupto | `DIAGNOSTIC_STAGING` | toda base legible, incluyendo ambas bases si existen | No como backup completo |

El snapshot de una fuente `RETIRED_READ_ONLY` se obtiene en modo readonly, sin intentar adquirir mantenimiento mutante sobre ella. Solo se permite incluirla cuando el fence durable y el cierre de conexiones se hayan demostrado; en otro caso el paquete se etiqueta incompleto/diagnóstico.

Un paquete no puede declararse `COMPLETE` si omite una base que la máquina de estados necesita para recuperar el estado capturado.

## 7. PC-05 y PC-18 — Restauración como flujo separado

La restauración no es una migración nueva y no reutiliza mecánicamente las transiciones de activación que presuponen una fuente V1 viva.

Estados de restauración propuestos, separados de los estados A3 de activación:

- `RESTORE_REQUESTED`
- `RESTORE_PACKAGE_VALIDATED`
- `RESTORE_STAGING_CREATED`
- `RESTORE_DOMAIN_VERIFIED`
- `RESTORE_CONTROL_ADOPTION_PENDING`
- `RESTORE_ACTIVATION_PENDING`
- `RESTORE_BOOT_ACKNOWLEDGED`
- `RESTORE_COMMITTED`
- `RESTORE_FAILED_RECOVERY_REQUIRED`

Reglas:

1. Validar el paquete antes de crear bases.
2. Crear bases temporales con nombres deterministas derivados de `restoreAttemptId`.
3. Si un intento previo existe, verificar íntegramente su identidad, paquete, manifiestos y fase antes de reanudar; nunca adoptar una base parcial por su nombre.
4. Crear control temporal solo para validación.
5. Verificar el dominio antes de adaptar `meta`.
6. Generar `recoveryEpoch` nuevo y nuevo `activationId`.
7. Adoptar el dominio mediante una escritura única del registro en el control real, bajo modo de recuperación y sin habilitar escrituras de negocio.
8. Exigir acuse durable de arranque sobre la base restaurada.
9. Solo entonces declarar `RESTORE_COMMITTED` y habilitar escrituras.

La activación por restauración debe tener su propia tabla de transiciones y fallos. No se simula una fuente viva ni se exige ejecutar `SOURCE_FENCED` sobre una fuente inexistente.

Restaurar en un segundo dispositivo requiere política de identidad específica. La restauración ordinaria conserva la identidad de origen como linaje, pero crea identidad de instalación nueva cuando se trata de una instalación distinta. Se registran `lineageId`, `restoredFromPackageId` y `restoreAttemptId`. No se permite que dos instalaciones activas compartan silenciosamente el mismo `installationId`.

## 8. PC-07 — Un solo punto de ruptura estructural

Se propone un único upgrade estructural de la base legado, ejecutado por la versión puente:

1. La versión puente identifica y preserva las fuentes conforme a A1.
2. Ejecuta un único upgrade no destructivo de la base fuente, creando el mecanismo durable `meta` y preservando íntegramente `state/main`.
3. El éxito de `versionchange` es evidencia local de que las conexiones que bloqueaban ese upgrade se cerraron en ese origen/partición de almacenamiento.
4. Si la solicitud recibe `blocked`, la activación no continúa. La solicitud pendiente permanece bajo control: en `onupgradeneeded` se vuelve a validar la intención vigente y se aborta la transacción de upgrade si ya no procede.
5. Tras el upgrade, todo shell puente/V2 debe pasar por gate durable de `meta`.
6. El fencing lógico posterior se realiza escribiendo `RETIRED_READ_ONLY` en `meta`, no mediante un segundo incremento de versión.
7. No se declara `SOURCE_FENCED` hasta verificar el estado durable y las condiciones de cierre.

La fuente elevada pero aún operativa no puede quedar en un estado sin contrato. Si el upgrade se completa y luego se cancela antes del fencing lógico, solo el shell puente compatible puede reanudar el modelo legado; V1 queda estructuralmente excluido de IndexedDB y cualquier escritura localStorage será detectada/cuarentenada por la política PC-01.

## 9. PC-08, PC-12, PC-13, PC-14 y PC-15 — Modelo de amenaza y clientes

### 9.1 Límite de almacenamiento

La unidad de fencing es el almacenamiento compartido por origen/perfil/partición en un dispositivo. Un dispositivo offline distinto no comparte automáticamente IndexedDB ni localStorage con otro dispositivo y no puede escribir en la base del primero.

El riesgo relevante son contextos que comparten el mismo almacenamiento: pestañas, PWA instalada cuando comparte partición, workers y shells servidos desde cachés. Las diferencias entre navegador y PWA instalada deben verificarse por plataforma.

### 9.2 Elegibilidad local

La elegibilidad se demuestra localmente por:

- build puente identificado y coherente con el motor cargado;
- upgrade estructural completado;
- registro `meta` legible y compatible;
- gate de cada mutación activo;
- ausencia de conexiones bloqueantes, acreditada por la finalización exitosa del upgrade;
- matriz A1 de fuentes localStorage/IndexedDB completada;
- ausencia de divergencia sin resolver.

El inventario de pestañas y BroadcastChannel son señales auxiliares, no prueba de fencing.

### 9.3 Solicitudes bloqueadas

Una solicitud IndexedDB que recibió `blocked` sigue pendiente hasta completarse o abortarse. El puente debe conservar el identificador de la solicitud y su estado. No se considera cancelada por ocultar la interfaz o vencer un timeout.

En `onupgradeneeded`, volver a validar dentro de la transacción de versión que el control sigue autorizando el upgrade. Si no, abortar. La interfaz permanece en «actualización pendiente» hasta conocer el resultado y releer control.

### 9.4 Shell y motor coherentes

Cada build debe exponer un identificador inmutable compartido entre HTML, JavaScript y protocolo. Si shell y motor declaran builds incompatibles, la aplicación queda bloqueada. La navegación y recursos estáticos deben tener estrategia de actualización coherente; se probarán Service Workers históricos cache-first y network-first y las cabeceras reales del hosting. No se usa `skipWaiting()` ni `clients.claim()` como prueba de cierre.

Las pruebas negativas de shells antiguos se ejecutan en QA aislado con datos sintéticos, no escribiendo deliberadamente en la fuente productiva durante la activación.

### 9.5 Revisión del estado legado

El puente debe incorporar una revisión monotónica del snapshot legado, porque V1 reemplaza el estado completo y no mantiene `dataGeneration`. Las escrituras puente a `state/main` y el contador correspondiente deben confirmarse en la misma transacción. Si no puede obtenerse una línea base consistente o hay dos pestañas con snapshots obsoletos, se bloquea y se requiere relectura/conciliación.

## 10. PC-06 — Identidad, clonación y linaje

- `installationId` identifica una instalación local, no a una persona ni a un dispositivo por huella.
- Backup conserva `sourceInstallationId` como dato de origen.
- Restauración sobre la misma instalación conserva identidad solo si se demuestra continuidad y no existe otra instancia activa con esa identidad.
- Restauración en instalación distinta genera nuevo `installationId` y conserva `lineageId`/origen.
- Toda restauración registra `restoredFromPackageId`, `restoreAttemptId`, `sourceInstallationId` y nueva época de recuperación.
- Si no puede determinarse si se trata de la misma instalación o una clonación, se bloquea la activación y se solicita decisión explícita.

## 11. Tabla de transiciones de activación y cancelación

Esta tabla reemplaza cualquier interpretación implícita de estados sin salida. Debe armonizarse con A3 en la especificación normativa.

| Estado actual | Evento/condición | Estado siguiente | Escrituras de negocio |
|---|---|---|---|
| `LEGACY_ACTIVE` | Preparación validada | `PREPARED` | Permitidas en fuente |
| `PREPARED` | Solicitud de quiesce | `QUIESCING` | Nuevos comandos suspendidos durante ventana |
| `PREPARED` | Cancelación antes de upgrade | `LEGACY_ACTIVE` | Se reanudan en fuente |
| `QUIESCING` | Upgrade bloqueado o fallo antes de completarse | `PREPARED` o `LEGACY_ACTIVE` tras abortar mantenimiento | Fuente operativa solo por puente compatible |
| `QUIESCING` | Upgrade completado, fence lógico aún no escrito | `QUIESCING` | Solo puente compatible; no V1 |
| `QUIESCING` | Fence durable verificado | `SOURCE_FENCED` | Fuente rechaza mutaciones |
| `SOURCE_FENCED` | Selector cambia durablemente | `SELECTOR_SWITCHED` | Ninguna hasta verificación |
| `SELECTOR_SWITCHED` | Verificación destino inicia | `VERIFYING_TARGET` | Ninguna hasta acuse |
| `VERIFYING_TARGET` | Validación y acuse durable correctos | `COMMITTED` | Permitidas solo en destino |
| Cualquier estado posterior a `SOURCE_FENCED` | Fallo/interrupción/ambigüedad | `ACTIVATION_FAILED_RECOVERY_REQUIRED` | Ninguna; solo diagnóstico/recuperación |
| `ACTIVATION_FAILED_RECOVERY_REQUIRED` | Procedimiento de recuperación validado | Estado explícito de reanudación definido por operación | Ninguna hasta acuse |

No existe cancelación que vuelva a habilitar escrituras en fuente después de `SOURCE_FENCED` sin un procedimiento compensatorio explícito y auditado. La tabla de transición posterior a ese estado debe definirse por la operación de recuperación; no se delega a un «operador» abstracto.

## 12. PC-09 — Lease y recuperación de backup

`BACKUP_SNAPSHOT` es un mantenimiento de solo captura, distinto de migración/restauración/reparación.

- Lease corto, propietario y token monotónico.
- No se extiende durante hash, serialización o descarga.
- La captura se realiza bajo transacción readonly coherente después de cerrar admisión de mutaciones.
- El mantenimiento se libera tras capturar y verificar identidad/generación, no tras descargar.
- Si la pestaña desaparece antes de liberar, el siguiente arranque puede abortar automáticamente el lease vencido si confirma que es `BACKUP_SNAPSHOT`, que no hubo escrituras de negocio bajo ese lease y que no hay fase de restauración/migración.
- Si la clasificación o propiedad es ambigua, no liberar automáticamente; modo recuperación.

El Gestor de Respaldos debe declarar que el único cambio productivo asociado al backup es el registro temporal/auditable de mantenimiento; el snapshot exportado no modifica datos de negocio.

## 13. Pruebas obligatorias antes de cerrar hallazgos

Todas están pendientes; no se han ejecutado.

| ID | Prueba | Criterio de aprobación |
|---|---|---|
| A4-PT-01 | V1 real tras upgrade intenta IndexedDB y cae a localStorage | Se confirma el fallback; no se afirma prevención |
| A4-PT-02 | V1 modifica localStorage después de la línea base | El siguiente puente detecta, preserva y bloquea antes de mutaciones |
| A4-PT-03 | Divergencia localStorage no se elimina ni sobrescribe | Ambas fuentes exportables e intactas |
| A4-PT-04 | evento storage ausente en mismo contexto | Checks de arranque/foco/pageshow/comando detectan |
| A4-PT-05 | Upgrade con varias pestañas y conexión bloqueante | `blocked` visible; no declarar fence hasta éxito |
| A4-PT-06 | Solicitud blocked se completa después de cancelación | `onupgradeneeded` revalida y aborta si la intención cambió |
| A4-PT-07 | Control ausente antes de cualquier V2 | Bootstrap legado solo con evidencia positiva completa |
| A4-PT-08 | Control ausente/corrupto tras evidencia V2 | Solo recuperación; nunca abrir fuente retirada como activa |
| A4-PT-09 | ControlRevision y relectura ABA | Cambios intermedios detectados |
| A4-PT-10 | Backup interrumpido durante captura | Paquete incompleto y lease BACKUP_SNAPSHOT recuperable |
| A4-PT-11 | Backup de estados intermedios | Incluye ambas bases o se etiqueta diagnóstico/incompleto |
| A4-PT-12 | Restauración de snapshot con maintenance activo | Manifiesto se valida antes de adaptación versionada de meta |
| A4-PT-13 | Restauración sin fuente viva | Flujo separado completa sin simular SOURCE_FENCED |
| A4-PT-14 | Restauración interrumpida y reintento | restoreAttemptId idempotente; no adoptar staging parcial |
| A4-PT-15 | Restauración en segundo dispositivo | Nueva identidad local y linaje preservado |
| A4-PT-16 | Service Workers históricos y skew shell/motor | No se habilitan operaciones con builds incompatibles |
| A4-PT-17 | Fuente retirada | Lectura readonly posible sin adquirir mantenimiento mutante |
| A4-PT-18 | Crash en cada transición de activación | Ningún estado intermedio habilita escrituras |
| A4-PT-19 | Dos contextos mutan durante adquisición de mantenimiento | Transacciones serializadas o abortadas sin escritura parcial |
| A4-PT-20 | Matriz de fuentes A1: IDB/localStorage | Ninguna fuente única o divergente se sobrescribe |

Las pruebas deben ejecutarse sobre bases sintéticas aisladas en navegadores objetivo. No se permiten pruebas destructivas sobre instalaciones productivas.

## 14. Propagación documental posterior a aprobación

Solo después de revisión independiente y aprobación expresa de A4:

1. Actualizar la Especificación Técnica A1/A2/A3 con los contratos aprobados.
2. Actualizar el Registro Canónico: RCS-07, perfiles, reglas de `dataGeneration`, claves y stores necesarios. Resolver las contradicciones de activación atómica.
3. Actualizar Gestor IndexedDB: selector, bootstrap, upgrade único, control y recuperación.
4. Actualizar Gestor de Respaldos: captura coordinada, perfiles, adaptación de restauración y control.
5. Actualizar Gestor de Concurrencia: lease BACKUP_SNAPSHOT, recuperación y modelo de almacenamiento local.
6. Actualizar Motor de Migración: fuente elevada por puente, cancelación previa al fence y separación migración/activación.
7. Actualizar Gestor de Transacciones: eliminar afirmaciones incompatibles de activación atómica.
8. Repropagar AUD-A3-03 a AUD-A3-06 y repetir auditoría cruzada.

No realizar esta propagación en paralelo ni introducir contratos parciales contradictorios.

## 15. Criterios de salida

A4 solo podrá proponerse para aprobación cuando:

- PC-01 a PC-19 tengan disposición explícita;
- no queden contradicciones con A3, Registro o gestores subordinados;
- la tabla de transiciones sea completa;
- control ausente/corrupto tenga ruta fail-closed definida;
- restauración tenga flujo independiente e idempotente;
- los perfiles de backup cubran estados intermedios;
- RCS-07 esté resuelta documentalmente;
- la auditoría independiente confirme el contrato;
- los prototipos requeridos confirmen los comportamientos de navegador que sustentan las garantías.

Aun después de aprobar el documento, no queda autorizada la migración productiva. La implementación requiere aprobación separada y pruebas integrales.

## 16. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Primer contrato propuesto A4; incorpora Opción A para PC-01 y rediseño de control, backup, restauración y fencing. | Borrador no aprobado |
