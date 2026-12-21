# Enmienda arquitectónica — PWA V2 con base independiente

**Proyecto:** Cubicador Forestal PWA V2  
**Versión:** 0.1  
**Estado:** PROPUESTA DOCUMENTAL — PENDIENTE DE AUDITORÍA Y APROBACIÓN  
**Rama:** `architecture/pwa-v2-independent`  
**Ámbito:** Aplicación web progresiva (PWA). No incluye la aplicación Android.

---

## 1. Propósito

Esta enmienda establece una dirección arquitectónica nueva para Cubicador Forestal PWA V2. La estrategia anterior de migración operativa V1→V2, junto con su protocolo de activación entre bases, deja de ser el camino de construcción para la nueva instalación.

La decisión se basa en el estado operativo confirmado por el responsable:

- Existía una sola instalación PWA activa, en un teléfono.
- La instalación era una versión antigua.
- El respaldo examinado contenía un comprador y tres ventas de prueba; el responsable confirmó que ningún registro era comercial real.
- El responsable eliminó la instalación/datos anteriores y decidió comenzar desde cero.
- No hay datos comerciales reales que deban migrarse.
- V2 se alojará en un subdominio propio, con HTTPS y origen independiente.
- La consulta histórica de V1, si se incorpora, será mediante un archivo JSON separado y estrictamente de solo lectura.

Esta simplificación elimina la necesidad de migrar ventas, compradores, piezas o movimientos desde V1. No elimina los requisitos de integridad, concurrencia, recuperación, respaldo ni actualización segura de V2.

**La enmienda no autoriza implementación, publicación ni despliegue.**

## 2. Decisiones confirmadas

| ID | Decisión | Estado |
|---|---|---|
| D-01 | V2 será una aplicación PWA independiente de V1. | Confirmada |
| D-02 | V2 se alojará en un subdominio propio con HTTPS y origen exclusivo. | Confirmada; dominio exacto pendiente |
| D-03 | Base operativa: `CubicadorForestalV2DB`. | Confirmada como nombre propuesto |
| D-04 | Versión inicial del esquema IndexedDB: 1. | Propuesta; requiere validación del catálogo |
| D-05 | V2 inicia con base vacía. | Confirmada |
| D-06 | No se migran compradores, ventas, precios, especies, piezas ni movimientos de V1. | Confirmada |
| D-07 | No existe comunicación directa ni dependencia operativa de la base V1. | Confirmada |
| D-08 | IndexedDB es la única fuente de verdad operativa. | Confirmada |
| D-09 | localStorage no se utiliza como persistencia alternativa de datos comerciales. | Confirmada |
| D-10 | Si IndexedDB falla, las operaciones que requieren persistencia se bloquean y se informa el error. | Confirmada |
| D-11 | Un respaldo JSON V1 podrá consultarse como evidencia histórica aislada, solo si se aprueba su visor. | Confirmada conceptualmente |
| D-12 | V1 queda como legado no operativo; no se intenta reactivar ni actualizar. | Confirmada |

La decisión de empezar desde cero no equivale a afirmar que una instalación futura estará libre de datos. La aplicación debe comprobar y manejar su propio estado inicial de forma segura.

## 3. Arquitectura de origen y despliegue

### 3.1 Origen independiente

V2 se publicará en un subdominio dedicado. El nombre DNS definitivo, proveedor, cuenta de alojamiento y configuración TLS siguen pendientes.

El subdominio debe constituir un origen web distinto de V1. No se acepta como sustituto una ruta `/v2/` dentro del mismo origen.

La separación por origen proporciona aislamiento del almacenamiento web del navegador entre V1 y V2, pero no constituye por sí sola un sistema de respaldo. Tampoco evita que el usuario borre los datos del sitio, que el navegador aplique políticas de cuota/evicción, ni que el dispositivo se pierda.

### 3.2 Recursos de despliegue

V2 tendrá recursos y nombres propios:

- shell HTML y hojas de estilo;
- módulos JavaScript;
- motor matemático versionado;
- manifiesto PWA;
- Service Worker propio;
- cachés con prefijo exclusivo de V2;
- identificador inmutable de build compartido por shell y módulos;
- política de actualización explícita.

No se reutilizará el Service Worker, el manifiesto ni los nombres de caché de V1.

### 3.3 Coherencia de build

Cada publicación debe declarar un `buildId` y una versión de contrato. El shell, el motor y los módulos críticos deben comprobar compatibilidad antes de habilitar operaciones mutantes. Un conjunto de recursos de builds incompatibles debe fallar cerrado: mostrar actualización/recarga requerida y no permitir escrituras.

No se presupone que `skipWaiting()` o `clients.claim()` garantizan que todas las pestañas estén ejecutando una versión coherente. Su uso y la estrategia de caché requieren pruebas en los navegadores objetivo.

## 4. Persistencia y modelo de datos

### 4.1 Base operativa

Nombre propuesto: `CubicadorForestalV2DB`  
Versión inicial propuesta: `1`

La base pertenece exclusivamente a V2. No se abrirá `CubicadorForestalDB` como base operativa ni se intentará detectar V1 para importar datos.

Antes de congelar el esquema inicial, el Registro Canónico debe revisarse y transformarse para eliminar stores y campos cuya única finalidad sea migrar V1, conservar staging de migración o coordinar una activación entre bases. No se eliminarán stores de auditoría, idempotencia, respaldos o recuperación que sigan teniendo una función real en V2.

### 4.2 Catálogo inicial de entidades

El modelo funcional debe contemplar, sujeto a reconciliación del Registro Canónico:

- especies y catálogo configurable;
- clientes;
- piezas/ítems y sus mediciones;
- registros inmutables de cálculos;
- operaciones de inventario y sus líneas tipadas;
- órdenes y líneas de orden;
- ventas y líneas de venta;
- eventos de auditoría;
- recibos de comandos idempotentes;
- metadatos de instalación/esquema/generación;
- registros de backup/restauración y sus intentos.

La estructura física definitiva (stores, keyPaths, índices, restricciones y límites transaccionales) no se declara aprobada por esta enmienda. Debe quedar consolidada en un Registro Canónico V2 independiente, sin residuos de la migración V1.

### 4.3 Fuente única de verdad

IndexedDB es la única fuente autoritativa de datos operativos.

- No usar localStorage como fallback de escrituras.
- No confirmar una operación comercial antes de que la transacción durable correspondiente complete.
- No mutar el estado en memoria como si estuviera persistido cuando la transacción falla.
- No realizar escrituras parciales entre stores que deban mantener invariantes conjuntas.
- Ante error, cuota agotada, base bloqueada, esquema incompatible o corrupción detectada, bloquear el comando afectado y conservar evidencia diagnóstica.

El estado en memoria y la interfaz son proyecciones de datos persistidos, no fuentes alternativas.

### 4.4 Inicialización vacía

El primer arranque crea la base con el esquema aprobado y metadatos mínimos de instalación. No debe insertar ventas, clientes, compradores, precios, especies históricas ni inventario heredado.

Si se requieren especies iniciales, su lista y tratamiento como catálogo inicial deben aprobarse expresamente antes de congelar el esquema. No se deben importar silenciosamente desde V1.

## 5. Motor matemático

Se conservan exactamente los cinco identificadores canónicos:

1. `UNODC_STANDING_TREE`
2. `SMALIAN_LOG`
3. `SAWN_METHOD_A`
4. `SAWN_METHOD_B`
5. `DOYLE_LOG`

El motor aprobado es independiente de la interfaz y de la persistencia. Esta enmienda no autoriza cambiar sus fórmulas, validaciones, unidades, normalizaciones ni precisión.

Reglas de continuidad relevantes:

- No implementar ni ofrecer el factor 270 en cálculos nuevos.
- Smalian mantiene su contrato PWA aprobado, incluido el coeficiente operativo 0,7854 (7854/10000), el orden obligatorio de diámetros A ≥ B y el factor comercial editable por cálculo conforme a la especificación vigente.
- UNODC conserva la constante π/4 canónica de 50 posiciones: `0.78539816339744830961566084581987572104929234984378`, identificador `PI_OVER_4_DECIMAL_50_V1`.
- Doyle mantiene su validación estricta de diámetro promedio bajo corteza mayor que 4 pulgadas.
- Método A y Método B conservan sus respectivas reglas de unidades y conversión comercial.
- El motor no debe utilizar Float/Double cuando el contrato de exactitud racional lo prohíba.
- Cada cálculo registrado conserva entradas originales y normalizadas, método/versión, parámetros, pasos matemáticos y resultado; los cálculos anteriores no se sobrescriben.

Cualquier discrepancia entre esta síntesis y la especificación matemática aprobada debe resolverse mediante trazabilidad a la decisión fuente, no mediante reinterpretación.

## 6. Límites funcionales y comerciales

Se mantienen las decisiones funcionales aprobadas:

- Cubicación es un módulo independiente.
- Al confirmar una cubicación, la pieza ingresa al inventario como disponible.
- El inventario es independiente de las ventas; no se deriva reconstruyéndolo desde ellas.
- Crear una orden no reserva automáticamente inventario.
- La reserva es explícita.
- Confirmar una venta genera la salida correspondiente del inventario.
- Una venta puede contener múltiples piezas, especies, lotes y métodos.
- El precio por pie tablar se registra en la línea correspondiente.
- Una pieza disponible sin movimientos puede corregirse según las reglas autorizadas.
- Una pieza reservada debe liberarse antes de una modificación incompatible.
- Una pieza vendida o con movimientos no se sobrescribe ni elimina físicamente; se corrige mediante operación compensatoria/auditada.
- Los identificadores son estables y los cálculos registrados son inmutables.

La conciliación de los stores y transacciones deberá reflejar el principio de un único libro físico autoritativo de movimientos de inventario, con cabecera y líneas tipadas. No se crearán libros físicos independientes que puedan divergir.

## 7. Consulta del legado V1

### 7.1 Forma permitida

La única vía prevista para consultar V1 desde V2 es un archivo JSON aportado explícitamente por el usuario. No habrá lectura directa de IndexedDB V1, comunicación entre orígenes, iframe de V1 ni importación automática.

El visor histórico, si se implementa, debe estar separado del dominio operativo y mostrar claramente que el contenido es histórico/no operativo.

### 7.2 Restricciones

El archivo histórico:

- no crea clientes operativos;
- no crea especies operativas;
- no crea piezas;
- no genera registros de cálculo;
- no genera entradas, reservas, salidas ni ajustes de inventario;
- no crea órdenes ni ventas;
- no alimenta reportes comerciales actuales;
- no se fusiona con stores operativos;
- no puede ser editado ni guardado como si fuera una entidad de V2.

La carga del JSON debe validar estructura, tamaño, versión/formato y límites de recursos. Debe tratar el archivo como dato no confiable. No ejecutar contenido, HTML, scripts ni fórmulas incluidas en el archivo.

### 7.3 Estado de la consulta histórica

El usuario aprobó conceptualmente la consulta de un respaldo JSON de V1 en modo de solo lectura. El formato exacto, el esquema soportado, la estrategia de validación y el alcance de visualización siguen pendientes de diseño y aprobación.

La aplicación debe poder operar completamente aunque no se cargue ningún archivo histórico.

## 8. Transacciones, concurrencia e idempotencia

La nueva arquitectura conserva los principios válidos de los diseños previos, pero requiere un diseño específico para una sola base operativa V2:

- Las invariantes que afectan varios stores se validan y escriben dentro de una transacción IndexedDB apropiada.
- Los recibos de comandos idempotentes se confirman en la misma transacción que el efecto del comando.
- Un reintento con el mismo identificador y fingerprint devuelve el resultado ya confirmado; un mismo identificador con payload distinto se rechaza.
- La validación de estado y la escritura deben estar protegidas contra carreras entre pestañas.
- BroadcastChannel puede informar cambios, pero no sustituye la autoridad transaccional.
- Web Locks, si se utilizan, son optimización y no sustituyen las invariantes dentro de IndexedDB.
- Los cambios de generación se actualizan en la misma transacción que los cambios de datos que cubren.
- La interfaz no muestra éxito antes del commit durable.
- Una transacción abortada no debe dejar efectos de dominio parciales.

Se debe especificar cómo se manejan pestañas suspendidas, cierres, `versionchange`, `blocked`, `onversionchange`, reinicios y actualizaciones del Service Worker.

## 9. Backup y restauración

La separación de V1 elimina la necesidad de un paquete coordinado V1+V2 y del protocolo de activación de dos bases. No elimina la necesidad de backup integral de V2.

### 9.1 Backup

El diseño debe incluir:

- manifiesto versionado;
- identidad de instalación y build;
- identificador y versión de esquema;
- fecha de captura como dato diagnóstico;
- lista completa de stores;
- conteos por store;
- canonicalización determinista;
- SHA-256 por contenido y/o paquete;
- validación de integridad referencial;
- detección de exportaciones truncadas;
- protección frente a mutaciones concurrentes durante la captura;
- indicación explícita de si el paquete es completo y restaurable.

La captura debe representar un snapshot coherente de una única base. La serialización y descarga no deben mantener bloqueadas las operaciones más tiempo del necesario.

### 9.2 Restauración

La restauración debe validar el archivo íntegro antes de modificar datos operativos. La estrategia (staging dentro de la misma base, base temporal V2 y sustitución controlada u otro protocolo) queda pendiente de diseño.

No se declara segura una restauración por el mero hecho de verificar SHA-256: también debe validar esquema, relaciones, estados, invariantes, identidad, versiones y compatibilidad.

Debe definirse un protocolo recuperable ante cierre inesperado en cada fase. No debe habilitarse la operación normal hasta que el arranque posterior verifique el estado restaurado.

### 9.3 Copia externa

Un backup descargado al mismo teléfono no es suficiente frente a pérdida o daño del dispositivo. El procedimiento operativo debe exigir una copia externa independiente (por ejemplo, computadora o almacenamiento remoto controlado por el usuario) y pruebas periódicas de restauración.

`navigator.storage.persist()` puede solicitar persistencia del almacenamiento, pero no sustituye respaldos externos ni garantiza conservación permanente.

## 10. Service Worker, offline y actualización

- V2 tendrá Service Worker propio, registrado únicamente bajo el origen V2.
- Los nombres de caché tendrán prefijo exclusivo y versión/build.
- No se reutilizarán cachés ni rutas de V1.
- El shell offline debe corresponder a un conjunto coherente de recursos.
- Una actualización no debe mezclar shell nuevo con motor antiguo ni viceversa.
- Se debe mostrar build instalado y build disponible.
- El proceso de actualización debe gestionar pestañas abiertas y solicitudes `versionchange`.
- Si no puede demostrarse coherencia del build o integridad de persistencia, las operaciones mutantes se bloquean.
- El modo offline solo habilita operaciones si la base IndexedDB está disponible, el esquema es compatible y la transacción puede confirmarse.

La aplicación no debe anunciar «guardado» si el dato solo existe en memoria o caché.

## 11. Seguridad, privacidad y límites

El origen exclusivo reduce el acoplamiento de almacenamiento con V1, pero no constituye una frontera de seguridad frente a XSS dentro del propio origen, extensiones del navegador, acceso físico al teléfono ni borrado del almacenamiento.

Requisitos de diseño:

- no almacenar secretos innecesarios;
- validar todos los datos de entrada;
- tratar JSON importado como no confiable;
- aplicar CSP y políticas de recursos compatibles con el hosting;
- no insertar contenido importado mediante HTML inseguro;
- registrar eventos de auditoría sin exponer datos sensibles innecesarios;
- informar claramente al usuario sobre almacenamiento local y responsabilidad de respaldos.

Autenticación multiusuario, sincronización entre dispositivos y backend central no forman parte de esta enmienda, salvo decisión posterior.

## 12. Riesgos residuales

| Riesgo | Tratamiento requerido |
|---|---|
| Pérdida/borrado de datos del sitio | Backup externo y restauración probada |
| Cuota agotada/evicción del navegador | Manejo fail-closed y respaldo |
| Corrupción de IndexedDB | Diagnóstico, exportación recuperable y restauración |
| Dos pestañas concurrentes | Transacciones e idempotencia |
| Shell/motor desincronizados | Build ID y gate de compatibilidad |
| Service Worker obsoleto | Estrategia de actualización y pruebas |
| JSON histórico malformado/malicioso | Validador aislado y visor read-only |
| Error de usuario al restaurar | Previsualización, confirmación y paquete preservado |
| Pérdida del teléfono | Copia externa independiente |
| Actualización de esquema defectuosa | Protocolo de upgrade probado con fixtures y rollback/recuperación |

## 13. Decisiones pendientes

No deben resolverse por inferencia:

1. Nombre DNS definitivo y proveedor de hosting.
2. Dominio de despliegue, headers, CSP y estrategia de publicación.
3. Congelación del Registro Canónico V2 (stores, keyPaths, índices y schemaVersion).
4. Catálogo inicial de especies: vacío o conjunto de especies precargadas aprobado.
5. Esquema exacto y límites del visor JSON histórico.
6. Contrato definitivo de backup y restauración de una sola base.
7. Política de retención de recibos idempotentes y eventos de auditoría.
8. Política de actualización de esquema y compatibilidad de builds.
9. Navegadores Android objetivo y matriz de pruebas.
10. Si se requiere autenticación o sincronización futura; no asumirlas en V2 inicial.

## 14. Criterios de aceptación documental

La arquitectura podrá pasar a auditoría independiente cuando:

- se haya consolidado el Registro Canónico V2 sin stores residuales de migración V1;
- el modelo de datos y los límites transaccionales sean coherentes;
- el contrato de comandos idempotentes esté alineado con el modelo;
- backup/restauración tenga máquina de estados y recuperación de fallos;
- actualización del Service Worker y shell tenga contrato verificable;
- el visor histórico esté aislado de stores operativos;
- las cinco fórmulas matemáticas se mantengan sin alteraciones;
- todas las decisiones pendientes estén explícitamente clasificadas;
- la matriz documental identifique autoridades y documentos históricos;
- una auditoría independiente no encuentre contradicciones críticas abiertas.

La aprobación de arquitectura no autoriza automáticamente programación, publicación, migración ni uso comercial. Cada etapa requiere autorización separada.

## 15. Trazabilidad inicial

| Fuente | Tratamiento en la nueva arquitectura |
|---|---|
| A1/A2/A3 — Especificación de integridad y migración | Conservar principios de integridad aplicables; retirar el flujo de migración V1 como camino operativo. |
| A4 — Contrato de recuperación y fencing | No aplicar como protocolo de activación V1→V2; conservar hallazgos útiles sobre localStorage, control, backup, restauración y fencing como antecedentes de riesgo. |
| EST-V2-001 — Estudio de viabilidad | Base de la decisión de origen independiente; sus recomendaciones deben reconciliarse con esta enmienda. |
| Arquitectura funcional PWA V2 | Vigente con ajustes para eliminar dependencia de migración. |
| Modelo de datos y migración PWA V2 | Requiere rediseño para instalación nueva sin migración; conservar entidades de dominio válidas. |
| Registro Canónico Stores PWA V2 | Requiere nueva versión canónica, sin stores exclusivos de migración V1/A3. |
| Gestor IndexedDB | Requiere adaptación a una sola base operativa y bootstrap de instalación nueva. |
| Gestor de transacciones/idempotencia | Principios vigentes; revisar detalles ligados a activación/migración. |
| Gestor de backups/restauración | Principios vigentes; rediseñar como backup/restauración de una sola base. |
| Gestor de concurrencia multipestaña | Principios vigentes; eliminar coordinación entre bases V1/V2 no aplicable. |
| Motor de migración V1→V2 | Histórico/no aplicable al arranque desde cero, salvo reutilización de patrones genéricos aprobados. |

## 16. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Primera propuesta de arquitectura independiente, sin migración comercial V1. | Pendiente de auditoría |
