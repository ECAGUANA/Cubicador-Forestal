# Propuesta técnica de cierre — AUD-A3-01 y AUD-A3-02
**Cubicador Forestal PWA V2**

**Estado:** propuesta de diseño para revisión independiente; no aprobada para implementación.  
**Rama:** `feature/pwa-v2-motor-matematico`  
**Alcance:** exclusivamente PWA V2. Android queda fuera.  
**Autoridad:** documento subordinado a `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` y al Registro Canónico de Stores. No modifica por sí mismo A3 ni el catálogo físico.

## 1. Propósito

Proponer contratos verificables para cerrar los dos hallazgos críticos de la auditoría independiente A3:

- **AUD-A3-01:** respaldo y restauración coordinados de la base de control `CubicadorForestalControl` y la base de dominio seleccionada.
- **AUD-A3-02:** barrera efectiva contra escrituras de shells V1/antiguos, incluidas pestañas abiertas, suspendidas, offline y Service Workers con caché anterior.

Este documento no declara resueltos los hallazgos. La resolución exige revisión cruzada, enmienda normativa, propagación a diseños subordinados y prototipo aislado con evidencia.

## 2. Límites y principios no negociables

1. No modificar `main`, el motor matemático, `index.html`, `sw.js`, datos locales ni bases productivas durante esta fase.
2. No ejecutar migraciones ni restauraciones reales.
3. No asumir atomicidad IndexedDB entre dos bases.
4. No declarar `SOURCE_FENCED` por mensajes BroadcastChannel, por la mera activación de un Service Worker o por un timeout.
5. No habilitar escrituras si el control está ausente, corrupto, ambiguo, en transición o no coincide con la base de dominio.
6. Una restauración nunca puede reconstruir un estado `COMMITTED` a partir de un backup, un nombre de base, una fecha, un hash aislado o una inferencia.
7. El sistema no debe presentar como guardado un cambio escrito únicamente en localStorage o en una copia no autoritativa.
8. Si no puede probarse el cierre de un cliente antiguo, la activación se detiene. La disponibilidad no prevalece sobre la integridad.

## 3. AUD-A3-01 — Paquete coordinado de recuperación

### 3.1 Unidad lógica del respaldo

El respaldo recuperable de una instalación A3 será un **paquete coordinado**, no dos archivos independientes que el usuario pueda confundir como equivalentes:

- snapshot de la base de control;
- snapshot completo de la base de dominio identificada por el control;
- manifiesto raíz del paquete;
- manifiestos individuales y SHA-256 de cada snapshot;
- evidencia de consistencia de la captura;
- versión del formato de paquete y perfiles de esquema usados.

El paquete debe identificar inequívocamente una sola instalación y una sola pareja control/dominio. No se permite combinar control de un paquete con dominio de otro.

### 3.2 Identidad y metadatos obligatorios

El manifiesto raíz debe incluir, como mínimo:

- `backupPackageId`: UUID aleatorio único del paquete;
- `backupSessionId`: UUID común a todos los componentes de la captura;
- `installationId`;
- `capturedAt` UTC ISO 8601;
- `controlDatabaseName` y versión/esquema del registro de control;
- `domainDatabaseName`, `schemaId` y `schemaVersion`;
- `activationId` y estado de activación observado al iniciar y finalizar la captura;
- `migrationId`, si existe;
- `dataGeneration` de dominio;
- `fencingToken` de dominio/control, cuando aplique;
- identificador/hash del manifiesto de dominio;
- identificador/hash del manifiesto de control;
- algoritmo de canonicalización y algoritmo hash;
- conteos por store, bytes y hashes por componente;
- resultado de las validaciones estructurales y de referencias;
- indicador explícito de paquete completo o incompleto.

Los valores ausentes se representan como desconocidos/null y se reportan; no se inventan.

### 3.3 Captura consistente entre bases

IndexedDB no proporciona una transacción atómica que abarque control y dominio. La consistencia se obtiene mediante un protocolo de quiescencia verificable:

1. Resolver el selector desde control y validar su integridad.
2. Adquirir mantenimiento exclusivo en la base de dominio mediante el mecanismo A3 vigente, incrementando/registrando el token de fencing correspondiente.
3. Persistir en el dominio un estado de mantenimiento que impida iniciar nuevas mutaciones. Las transacciones mutantes deben comprobarlo dentro de la misma transacción que escribe.
4. Esperar la finalización o aborto de comandos ya iniciados; cerrar las conexiones de dominio de las demás pestañas. La coordinación entre pestañas es una señal operativa, no la autoridad.
5. Capturar el snapshot completo del dominio y registrar su `dataGeneration`, `fencingToken` y manifiesto.
6. Capturar el registro de control y registrar `activationId`, estado y referencia exacta al dominio.
7. Volver a leer los metadatos de control y dominio. La captura solo es consistente si siguen correspondiendo al mismo `backupSessionId`, instalación, activationId, base, generación y token, y si el dominio permaneció cercado durante toda la captura.
8. Calcular/verificar hashes, conteos y estructura. Solo entonces finalizar el manifiesto raíz como `COMPLETE`.
9. Liberar mantenimiento mediante una operación explícita y auditable, únicamente si el estado de activación no cambió y la captura finalizó correctamente.

Si hay cierre inesperado, pérdida de pestaña, cambio de selector, cambio de generación, error de hash o interrupción, el paquete queda `INCOMPLETE` y no es restaurable como paquete completo. No se libera automáticamente un mantenimiento cuyo estado no pueda verificarse; se entra en recuperación.

**Nota:** si no se puede garantizar el quiesce de todos los escritores o la lectura consistente de cada store, no se etiqueta la captura como consistente. La alternativa no es rebajar silenciosamente el criterio: es ofrecer un snapshot diagnóstico no restaurable como paquete coordinado.

### 3.4 Perfiles y compatibilidad

El formato debe distinguir explícitamente:

- `V1_LEGACY_ONLY`: snapshot opaco de la fuente V1; no incluye selector A3 ni se presenta como paquete coordinado.
- `V2_DOMAIN_ONLY`: respaldo de dominio aislado; no basta para recuperar la selección operativa A3.
- `A3_CONTROL_ONLY`: respaldo diagnóstico del control; no basta para recuperar datos de dominio.
- `A3_RECOVERY_PACKAGE`: paquete coordinado completo control + dominio + manifiestos + prueba de consistencia.

La matriz de stores obligatorios/condicionales se versiona por `schemaId/schemaVersion`; el perfil de control tiene su propio esquema y catálogo. El control no se agrega al Registro Canónico de stores de dominio.

### 3.5 Restauración segura

La restauración se realiza siempre en nombres de base nuevos y aislados. Nunca se sobrescribe directamente la pareja productiva:

1. Validar el paquete completo, sus hashes, perfiles, versiones, identidad y manifiestos antes de crear bases.
2. Crear una base de dominio temporal con nombre nuevo y restaurar todos los stores del snapshot de dominio.
3. Validar estructura, conteos, claves, índices, referencias, invariantes y `dataGeneration`.
4. Crear una base de control temporal independiente. No copiar el estado histórico `COMMITTED` como estado operativo.
5. Crear un registro de recuperación nuevo, asociado a un **nuevo** `activationId`, que señale las bases restauradas y quede en modo fail-closed `ACTIVATION_FAILED_RECOVERY_REQUIRED` (o el estado de recuperación equivalente que la enmienda normativa apruebe).
6. Verificar que la base de dominio restaurada coincide exactamente con el manifiesto y con la identidad/generación/token esperados.
7. Ejecutar el protocolo completo de activación A3 como una activación nueva; no saltar directamente al destino por estar presente en el backup.
8. Habilitar escrituras solo después de que la verificación de arranque haya producido un acuse durable para el nuevo activationId.

Si la restauración falla en cualquier paso, conservar las bases temporales para diagnóstico o eliminarlas únicamente mediante limpieza explícita, identificada y probada. La pareja productiva anterior no se altera.

**Prohibición expresa:** el backup puede conservar el estado histórico `COMMITTED` como evidencia de lo que ocurrió en el pasado, pero el proceso de restauración no puede usarlo como autorización presente. El nuevo control comienza en recuperación y requiere una activación nueva.

## 4. AUD-A3-02 — Fencing de shells V1 y clientes antiguos

### 4.1 Hecho observado en el código actual

La rama inspeccionada conserva el esquema legado conocido:

- base `CubicadorForestalDB`;
- IndexedDB versión `1`;
- object store `state`;
- clave `main`.

La apertura actual usa `indexedDB.open(DB_NAME, DB_VERSION)` con `DB_VERSION=1`. Si la apertura falla, el código actual intenta cargar desde localStorage; la persistencia también puede escribir en localStorage cuando no hay conexión IndexedDB. El Service Worker actual usa caché offline, `skipWaiting()` y `clients.claim()`, pero no implementa un gate de control A3 ni fencing de clientes.

Por tanto, **no basta** con elevar la versión de IndexedDB: un shell antiguo puede recibir un error de apertura y caer en su ruta localStorage. Eso puede crear una copia divergente y una falsa percepción de guardado aunque ya no escriba en la base autoritativa.

### 4.2 Objetivo verificable

El objetivo del fencing no es prometer que un navegador pueda borrar o detener remotamente cualquier código offline ya almacenado. El objetivo exigible es:

- ningún cliente antiguo puede escribir en la base autoritativa después de que se declare `SOURCE_FENCED`;
- ningún cliente antiguo puede convertir un fallback localStorage en un guardado exitoso o en una fuente alternativa;
- cualquier cliente incompatible queda bloqueado en modo no operativo/solo lectura y recibe una instrucción de actualización/recuperación;
- la activación no avanza mientras exista una conexión antigua capaz de escribir en la fuente.

### 4.3 Versión puente obligatoria

Antes de cualquier migración real debe publicarse una versión puente, anterior a la activación V2, con responsabilidades mínimas:

1. Consultar el registro de control antes de cargar datos operativos.
2. Introducir en la base fuente un mecanismo durable de fencing, preservando íntegramente `state/main`.
3. Hacer que toda mutación pase por un gate transaccional que compruebe el estado de `meta` y rechace escrituras si la fuente está en mantenimiento o `RETIRED_READ_ONLY`.
4. Eliminar el fallback silencioso a localStorage para datos de negocio. Si IndexedDB falla, la aplicación queda bloqueada en modo de diagnóstico; no muestra éxito ni permite mutaciones.
5. Implementar `onversionchange`, `onblocked`, cierre explícito de conexiones y un aviso visible que impida continuar cuando una actualización esté bloqueada.
6. En cada retorno de foco/visibilidad y antes de cada comando mutante, volver a validar selector, token y estado de la base. Una validación al arrancar no es suficiente.
7. El Service Worker puente debe gestionar la actualización de forma explícita, comunicar versión/build a los clientes, no asumir que `skipWaiting/clients.claim` prueba cierre de páginas y no borrar cachés antiguas hasta verificar la transición.
8. La interfaz debe identificar build/protocolo y negar operaciones de negocio si el shell no es compatible con el protocolo de fencing.

### 4.4 Barrera estructural para shells anteriores

La versión puente debe diseñar y probar una actualización estructural de IndexedDB que haga incompatible la apertura antigua de la base fuente, preservando los datos:

- comprobar primero las versiones reales de la base en una copia de prueba;
- ejecutar el upgrade no destructivo solo tras respaldo validado;
- conservar store `state`, keyPath y registro `main` sin transformación ni borrado;
- comprobar el comportamiento real del shell anterior cuando intenta abrir con versión explícita 1;
- comprobar también el caso en que una versión antigua abre sin versión explícita, si existe en cualquier build soportado;
- comprobar la ruta de error y el fallback localStorage del shell antiguo;
- confirmar que el cliente antiguo no puede modificar la base fuente ni mostrar una escritura local como confirmada.

La incompatibilidad de versión de IndexedDB puede impedir que un cliente antiguo abra una base ya elevada, pero **no se considera por sí sola suficiente**: debe probarse el comportamiento completo del shell, especialmente sus rutas de fallback y cualquier otra persistencia.

### 4.5 Pestañas abiertas, suspendidas y conexiones bloqueantes

- Toda conexión puente debe responder a `versionchange` cerrándose y notificando a la interfaz.
- El proceso de upgrade debe manejar `blocked` con estado visible y no continuar por timeout.
- Una pestaña suspendida que despierte debe revalidar control y `meta` antes de cualquier lectura operativa o escritura.
- Si una pestaña no cierra su conexión, no se declara cercada la fuente.
- BroadcastChannel/Web Locks ayudan a coordinar, pero no sustituyen la verificación durable ni la barrera transaccional.
- Tras `SOURCE_FENCED`, cada transacción mutante de la fuente debe rechazar escrituras por el estado durable de `meta`, aunque un cliente puente conserve una conexión antigua.

### 4.6 Clientes offline y límite de garantía

Un cliente que permanece offline puede conservar un shell antiguo en caché. No existe una forma fiable de enviarle una actualización mientras está desconectado. Por ello:

- una instalación que no haya recibido y ejecutado la versión puente no es elegible para migración/activación;
- si se detecta un cliente incompatible, una conexión bloqueante o evidencia insuficiente, se detiene el proceso en `QUIESCING`;
- no se declara `SOURCE_FENCED` basándose en una lista incompleta de pestañas, en la ausencia de mensajes o en el transcurso de un plazo;
- cuando el cliente vuelva online, debe descargar/ejecutar la versión puente, pasar validaciones y cerrar conexiones anteriores antes de reintentar;
- si el cliente no vuelve o no puede actualizarse, esa instalación permanece en el modelo legado y la activación V2 queda bloqueada indefinidamente para esa instalación.

No se propone un bypass manual para “forzar” la activación. El coste de esperar es menor que el riesgo de aceptar escrituras tardías sobre una fuente que se cree retirada.

### 4.7 Secuencia de elegibilidad para SOURCE_FENCED

La secuencia propuesta es:

1. **Inventario de clientes:** obtener evidencia de build/protocolo de cada cliente conectado y pestaña visible/activa conocida. Esto es evidencia auxiliar, no prueba universal de clientes offline.
2. **Gate de versión puente:** confirmar que la instalación ya opera con el build puente y que no hay ruta de fallback a almacenamiento alternativo.
3. **Quiesce:** cerrar admisión de nuevos comandos y esperar a que los comandos en curso terminen o aborten.
4. **Cierre de conexiones:** solicitar cierre a todas las pestañas; verificar que el upgrade de versión no está bloqueado.
5. **Upgrade estructural:** elevar la versión de la fuente y preservar `state/main`; verificar que los shells anteriores no pueden reabrir/escribir.
6. **Fencing durable:** escribir `RETIRED_READ_ONLY` y activationId/fencingToken dentro de una transacción que incluya `meta`.
7. **Pruebas negativas:** intentar desde fixtures de shells anteriores y pestañas puente suspendidas abrir/escribir; todas deben fallar sin modificar la fuente.
8. Solo entonces registrar `SOURCE_FENCED` en el control.

Cualquier fallo, bloqueo o resultado ambiguo deja la instalación en estado sin activación y en modo recuperación/solo lectura según el punto alcanzado.

## 5. Matriz mínima de pruebas para cierre

### AUD-A3-01 — Backup/restauración coordinados

| ID | Escenario | Resultado exigido |
|---|---|---|
| BK-01 | Captura con dos pestañas puente | Paquete completo con misma instalación, activationId, generación y token |
| BK-02 | Mutación concurrente durante captura | Mutación bloqueada o captura abortada; nunca paquete falsamente consistente |
| BK-03 | Cierre/crash entre snapshot de dominio y control | Paquete INCOMPLETE, no restaurable como coordinado |
| BK-04 | Hash de un componente alterado | Validación rechazada antes de crear bases |
| BK-05 | Control y dominio de paquetes distintos | Rechazo por identidad/sessionId/manifiestos |
| BK-06 | Restauración de backup históricamente COMMITTED | Nuevo control queda en recuperación; no habilita escrituras |
| BK-07 | Falla durante restauración temporal | Productivo intacto; temporales identificadas y sin selector activo |
| BK-08 | SchemaVersion no soportado | Restauración bloqueada sin transformación implícita |
| BK-09 | Falta un store obligatorio | Paquete rechazado como incompleto |
| BK-10 | Repetir restauración con el mismo packageId | Sin duplicación ni sustitución silenciosa |

### AUD-A3-02 — Fencing y compatibilidad

| ID | Escenario | Resultado exigido |
|---|---|---|
| FG-01 | Shell V1 con IndexedDB versión explícita 1 | No puede abrir/escribir la fuente elevada |
| FG-02 | Shell V1 con error de apertura | Fallback localStorage no se presenta como persistencia válida |
| FG-03 | Shell antiguo con conexión abierta | Upgrade queda blocked; no se declara SOURCE_FENCED |
| FG-04 | Pestaña puente suspendida antes del fencing | Al despertar revalida y rechaza mutación |
| FG-05 | Cliente offline sin versión puente | Instalación no elegible; activación bloqueada |
| FG-06 | Service Worker antiguo con caché anterior | No consigue habilitar operaciones sobre fuente cercada |
| FG-07 | Apertura de pestaña nueva desde shell antiguo cacheado | No puede abrir ni mutar la fuente ni usar fallback operativo |
| FG-08 | Mutación iniciada antes de quiesce | Termina antes de la barrera o aborta completamente |
| FG-09 | Mutación posterior a SOURCE_FENCED | Abortada por fencing transaccional |
| FG-10 | Control ausente/corrupto o token no coincidente | Solo lectura/recuperación; nunca selección por defecto |

**Criterio:** todos los casos críticos deben ejecutarse en navegadores objetivo con evidencia reproducible. Simulaciones unitarias no sustituyen las pruebas reales de IndexedDB, Service Worker, offline, pestañas y suspensión.

## 6. Dependencias documentales que deberán propagarse

Después de aprobar esta propuesta, la revisión debe actualizar de forma coordinada:

1. Especificación Técnica A3: añadir contrato normativo de paquete coordinado y fencing puente, con estados y recuperación compatibles.
2. Gestor de Respaldos: perfiles V1, dominio V2, control A3 y paquete coordinado; manifiestos y restauración fail-closed.
3. Gestor IndexedDB: bootstrap puente, upgrade legado, fallback bloqueado, resolución de control y tratamiento de conexiones.
4. Gestor de Concurrencia: quiesce, pestañas suspendidas, leases/fencing y pruebas negativas.
5. Motor de Migración: prerequisito de elegibilidad de instalación, gate de versión puente y prohibición de avanzar si clientes no compatibles.
6. Registro Canónico: no incorporar la base de control como stores de dominio; referenciar su perfil separado y eliminar cualquier activación atómica entre bases.
7. Auditoría independiente: reexaminar AUD-A3-01 y AUD-A3-02 con evidencia y registrar PASS/FAIL, no solo coherencia textual.

La propagación se hará con cambios versionados y referencias cruzadas. No se actualizarán documentos subordinados antes de aprobar el contrato normativo que los gobierna.

## 7. Decisiones pendientes para revisión

- Confirmar el formato y el catálogo del registro de control, incluida su schemaVersion.
- Definir exactamente cómo se adquiere y libera mantenimiento sin dejar una instalación bloqueada tras un crash.
- Determinar el esquema de upgrade de la base fuente y su versión puente real, después de inspeccionar todas las rutas de apertura del código desplegado.
- Definir qué evidencia mínima de build/protocolo se conserva por instalación y cómo se trata una instalación que no vuelve online.
- Confirmar si la restauración siempre requiere una activación nueva (recomendación de esta propuesta: sí).
- Revisar la interacción entre el registro de control restaurado, el fencingToken y el estado durable de la base de dominio.

## 8. Dictamen provisional

Esta propuesta establece una ruta técnicamente conservadora, pero **AUD-A3-01 y AUD-A3-02 siguen ABIERTOS** hasta completar:

- revisión independiente de este documento;
- enmienda normativa A4 o revisión equivalente de A3;
- propagación documental y auditoría cruzada;
- prototipo aislado con todas las pruebas de la sección 5.

No se ha modificado código, motor matemático, `index.html`, `sw.js`, datos locales, IndexedDB productiva, `main` ni el proyecto Android. No se ha ejecutado backup, restauración o migración.
