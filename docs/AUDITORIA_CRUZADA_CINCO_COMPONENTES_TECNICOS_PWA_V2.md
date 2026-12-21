# Auditoría cruzada — Cinco componentes técnicos PWA V2

**Estado:** auditoría documental estática; hallazgos abiertos, no aprobada como arquitectura final.  
**Fecha:** 2026-12-21  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2. Android queda fuera.  
**Rama auditada:** `feature/pwa-v2-motor-matematico`  
**Restricciones:** no se modificó código, `main), motor matemático, `index.html) ni datos locales. Esta auditoría no autoriza implementación, migración ni restauración.

---

## 1. Dictamen ejecutivo

Los cinco diseños cubren las responsabilidades principales y comparten principios correctos: IndexedDB como autoridad transaccional, commits atómicos, idempotencia durable, preservación del legado, staging, validación antes de activar y coordinación entre pestañas.

**Dictamen: NO LISTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN.**

La arquitectura todavía no cierra el mecanismo común que conecta las transacciones ordinarias con el bloqueo de mantenimiento. Tampoco existe un inventario canónico de stores que incluya los stores técnicos requeridos por los cinco componentes. Hay decisiones de backup, migración y restauración que dependen de ese inventario y del protocolo de mantenimiento.

No se identificó una contradicción que obligue a cambiar las fórmulas o reglas del motor matemático. El motor permanece fuera del alcance de esta auditoría.

## 2. Documentos inspeccionados

| Componente | Documento | SHA auditado |
|---|---|---|
| 1. Persistencia | `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | `9994edc7b96b3d3b841e88e6b04690eb941dad7d` |
| 2. Transacciones | `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md` | `9a54926cd84ab784b9d142989d43417d2d027674` |
| 3. Backup/restauración | `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md` | `b7fce62d532012b3b0c5b3fe7c90fa688721b6e8` |
| 4. Migración | `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md` | `783509dcba204a661044be7750e6b94acf40acec` |
| 5. Concurrencia | `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | `52ec8c3076ef465959afee5b1c8f58dd1641b521` |

También se contrastaron:
- `MODELO_DATOS_Y_MIGRACION_PWA_V2.md`;
- `ARQUITECTURA_FUNCIONAL_PWA_V2.md`;
- `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md`, Anexo A1.

La revisión fue documental y estática. No se ejecutaron pruebas de navegador, IndexedDB, Service Worker, backups ni concurrencia real.

## 3. Hallazgos críticos

### AUD-X-01 — No existe un contrato transaccional común para el bloqueo de mantenimiento

**Severidad:** CRÍTICA  
**Componentes:** IndexedDB, transacciones, backup, migración y concurrencia.

El gestor de concurrencia exige que toda transacción mutante comparta un store de control con la adquisición del mantenimiento, para serializar correctamente comandos ordinarios contra migración/restauración/backup. Propone incluir `meta) en cada transacción o crear `coordination).

Sin embargo:
- el diseño de transacciones enumera `commandReceipts) y stores de dominio, pero no incluye `meta)/`coordination) como store obligatorio común;
- el gestor IndexedDB no define un store `coordination);
- el gestor de concurrencia deja esta decisión como pendiente.

**Riesgo:** una bandera de mantenimiento puede cambiar mientras una transacción de negocio ya fue iniciada o no comparte el mismo alcance transaccional. Un chequeo previo en UI no cierra esa carrera.

**Corrección requerida:** decidir un único store de control compartido e incluirlo obligatoriamente en cada transacción mutante y en la adquisición/renovación/finalización del mantenimiento. La comprobación del estado de mantenimiento y la escritura de dominio deben pertenecer a la misma transacción. Definir también la interacción con `versionchange) y upgrades.

**Bloquea:** implementación de comandos, backup consistente, migración y restauración productiva.

### AUD-X-02 — Inventario de stores incompleto y distribuido entre documentos

**Severidad:** CRÍTICA  
**Componentes:** los cinco.

El modelo de datos inicial enumera stores de dominio. Otros diseños introducen:
- `commandReceipts`;
- `migrationRuns`;
- `migrationBatches`;
- `migrationRecords`;
- `migrationIssues`;
- `migrationStaging) o base temporal;
- registro de mantenimiento en `meta) o store `coordination);
- `dataGeneration) en `meta).

No existe un catálogo único aprobado que clasifique cada store como obligatorio, opcional, temporal, staging o reconstruible, con versión, clave primaria, índices, propietario y reglas de backup/restauración.

El gestor IndexedDB todavía no incluye explícitamente `commandReceipts), y el diseño de transacciones deja pendiente que IndexedDB incorpore ese store. El backup exige incluir todos los stores obligatorios, pero no puede cerrar esa lista mientras la arquitectura siga abierta.

**Riesgo:** esquema incompleto, backups declarados FULL que omitan datos técnicos esenciales, migraciones no reanudables o restauraciones que pierdan recibos/checkpoints.

**Corrección requerida:** crear un Registro Canónico de Stores V2 y usarlo como fuente única en los cinco diseños. Para cada store definir nombre, clave, índices, versión introducida, propietario, mutabilidad, datos sensibles, inclusión en backup y comportamiento durante migración/restauración.

**Bloquea:** congelación del esquema, backup V2 completo, implementación de idempotencia y migración.

### AUD-X-03 — Fencing token y lease aún no tienen contrato seguro completo

**Severidad:** CRÍTICA  
**Componente principal:** concurrencia; dependencias con migración y restauración.

El diseño propone fencing tokens monotónicos y leases, pero deja pendientes:
- algoritmo de incremento atómico;
- persistencia y alcance del contador;
- comportamiento al restaurar un backup antiguo;
- expiración ante relojes adelantados/atrasados;
- recuperación cuando una pestaña propietaria reanuda después de suspensión.

**Riesgo:** un propietario antiguo podría intentar continuar una tarea exclusiva después de que otro contexto haya recuperado el mantenimiento. La restauración de un snapshot antiguo podría hacer retroceder un token si se guarda dentro de los datos restaurables sin protección.

**Corrección requerida:** definir autoridad y monotonicidad del token en almacenamiento transaccional no restaurable hacia atrás sin un protocolo de recuperación. Cada lote/etapa debe validar token y maintenanceId dentro de la transacción que escribe. Definir cómo restauración y migración invalidan propietarios previos.

**Bloquea:** tareas exclusivas reanudables y recuperación segura de mantenimiento.

## 4. Hallazgos altos

### AUD-X-04 — Contrato de backup durante migración incompleto

**Severidad:** ALTA  
**Componentes:** backup y migración.

El backup contempla incluir `legacyState), store legado `state), recibos y stores de lotes de migración si se aprueban. También deja pendiente la política de incluir recibos idempotentes y datos temporales de migración durante una migración incompleta.

La migración, por su parte, usa staging, lotes confirmados y snapshot original.

**Riesgo:** un backup tomado durante PREPARING/RUNNING/VALIDATING podría ser ambiguo: contener un staging parcial, no contener checkpoints necesarios o aparentar un V2 completo sin estar activado.

**Corrección requerida:** definir perfiles distintos:
1. backup operativo V2 comprometido;
2. paquete de recuperación de migración en curso;
3. snapshot V1 legado;
4. backup de diagnóstico/staging, explícitamente no restaurable como V2 operativo.

Cada perfil debe fijar stores, estados admisibles, garantías y procedimiento de recuperación. Prohibir etiquetar como `V2_FULL) un conjunto con migración no comprometida.

### AUD-X-05 — Canonicalización y huellas siguen sin especificación única

**Severidad:** ALTA  
**Componentes:** transacciones y backup.

El gestor de transacciones requiere fingerprint canónico para payloads y el backup requiere canonicalización para SHA-256. Ambos documentos reconocen que `JSON.stringify) no basta y dejan pendiente la definición compartida.

**Riesgo:** reintentos legítimos pueden producir conflictos falsos o payloads distintos pueden compartir una representación ambigua. También puede variar el digest entre exportaciones equivalentes.

**Corrección requerida:** especificar un contrato versionado común de canonicalización, con perfiles explícitos para payload de comando y contenido de backup. Definir orden de claves, arrays, ausente/null, Unicode, números exactos, tipos especiales, codificación y rechazo de valores no soportados. Añadir vectores de prueba compartidos.

### AUD-X-06 — Protocolo de snapshot consistente necesita un único mecanismo de barrera

**Severidad:** ALTA  
**Componentes:** backup y concurrencia.

Backup propone suspender nuevos comandos, esperar los que están en curso y capturar una lectura consistente. Concurrencia propone un mantenimiento durable y un marcador `dataGeneration), pero deja pendiente el contador global o por dominio y el store común.

**Riesgo:** la pausa puede ser solo visual y no impedir una escritura iniciada desde una pestaña que no recibió el mensaje. Un snapshot por transacciones separadas puede mezclar generaciones.

**Corrección requerida:** hacer que la barrera de backup use exactamente el mismo protocolo transaccional de mantenimiento de AUD-X-01. Preferir una transacción readonly común si el volumen lo permite; si se usa captura por generación, demostrar consistencia y reintento cuando cambia la generación. Mensajes de canal solo notifican.

### AUD-X-07 — Decisiones de ventas de prueba no están propagadas a los documentos funcionales base

**Severidad:** ALTA  
**Componentes:** migración, modelo de datos y arquitectura funcional.

El diseño de migración ya incorpora la decisión del usuario: las ventas actuales son datos de prueba, fueron eliminadas y no deben generar ventas históricas ni piezas `SOLD`. Sin embargo:
- `MODELO_DATOS_Y_MIGRACION_PWA_V2.md) aún describe migrar todas las líneas históricas a piezas SOLD;
- `ARQUITECTURA_FUNCIONAL_PWA_V2.md) mantiene la misma regla genérica de ventas históricas.

**Riesgo:** una persona que implemente basándose solo en los documentos funcionales puede reintroducir ventas de prueba como historial y crear inventario ficticio.

**Corrección requerida:** actualizar ambos documentos con una regla de precedencia explícita: para la instalación/fuente actual, ventas identificadas como prueba y sus líneas quedan excluidas del modelo operativo; backups que las contengan se preservan como snapshot, no se reimportan. La regla general de migración histórica solo aplica a ventas comerciales reales verificadas de otras fuentes y con alcance aprobado.

### AUD-X-08 — Restauración productiva no tiene estrategia de activación resuelta

**Severidad:** ALTA  
**Componente:** backup/restauración; dependencias con IndexedDB y concurrencia.

El diseño rechaza reemplazos store por store, pero no decide entre base paralela, staging y selector de base activa. También requiere coordinación de todas las pestañas y mantenimiento.

**Riesgo:** una interrupción durante reemplazo podría dejar una mezcla de stores o una base inaccesible.

**Corrección requerida:** prototipar en navegador real una estrategia de activación/reemplazo y recuperación por interrupción. No implementar restauración productiva hasta demostrar atomicidad lógica y recuperación en cada punto de fallo.

### AUD-X-09 — Modelo de datos y diseño técnico no tienen aún una única fuente de verdad

**Severidad:** ALTA  
**Componentes:** modelo funcional y cinco diseños.

El modelo de datos repite dos secciones de decisiones funcionales y su catálogo inicial de stores no refleja los stores técnicos posteriores. Algunos documentos técnicos son más recientes que el modelo y otros dejan decisiones en pendiente.

**Riesgo:** duplicación editorial y decisiones divergentes según qué documento consulte quien implemente.

**Corrección requerida:** definir jerarquía documental: decisiones funcionales aprobadas; registro canónico de datos/stores; especificación técnica transversal; diseños de componentes subordinados. Añadir matriz de trazabilidad con decisión, documento propietario, documentos consumidores y estado.

## 5. Hallazgos medios

### AUD-X-10 — Alcance multi-pestaña puede confundirse con multi-dispositivo

**Severidad:** MEDIA  
El gestor de concurrencia coordina pestañas que comparten una misma base local. No sincroniza instalaciones distintas, teléfonos o computadoras. Esta limitación está indicada, pero debe figurar en la arquitectura de despliegue y en la interfaz para evitar asumir sincronización remota.

### AUD-X-11 — Retención de recibos y tamaño de auditoría sin política

**Severidad:** MEDIA  
El gestor de transacciones prohíbe purgar recibos hasta definir retención, backup y ventana de reintento. Falta cuantificar crecimiento, retención y compatibilidad con restauración. La política no debe debilitar idempotencia de comandos repetibles ni eliminar evidencia comercial.

### AUD-X-12 — Criterios de salida no están armonizados

**Severidad:** MEDIA  
Los componentes tienen criterios de salida propios, pero algunos piden diseño listo para revisión y otros pruebas implementadas en navegadores. Debe existir una puerta común de aprobación que distinga: diseño cerrado, prototipo técnico, pruebas de integración, aprobación de implementación, piloto y migración real.

## 6. Matriz de dependencias y orden recomendado

| Orden | Trabajo | Dependencias | Resultado requerido |
|---|---|---|---|
| 1 | Registro Canónico de Stores V2 | Modelo de datos + los cinco diseños | Inventario único de stores, claves, índices y backup |
| 2 | Contrato de control transaccional | IndexedDB + transacciones + concurrencia | Store de control común incluido en toda escritura |
| 3 | Fencing y mantenimiento | Contrato de control + migración + backup | Lease, token monotónico y recuperación verificables |
| 4 | Canonicalización versionada | Transacciones + backup | Vectores de prueba compartidos |
| 5 | Perfiles de backup y recuperación | Stores + migración + mantenimiento | V1, V2 comprometido y recuperación de migración separados |
| 6 | Protocolo de snapshot | Mantenimiento + generación | Snapshot consistente demostrado |
| 7 | Política de ventas de prueba | Decisión de usuario | Misma regla en modelo, arquitectura y migrador |
| 8 | Estrategia de restauración | IndexedDB + backup + concurrencia | Activación segura demostrada |
| 9 | Matriz de trazabilidad y puertas | Todos | Criterio común de aprobación |

## 7. Decisiones técnicas recomendadas para cerrar

1. **Store de control:** preferir un store dedicado `coordination) o un registro de control claramente delimitado, incluido en todas las transacciones mutantes y tareas de mantenimiento. No dispersar la bandera entre memoria, BroadcastChannel y localStorage.
2. **Store `commandReceipts):** incorporarlo explícitamente al Registro Canónico de Stores y al esquema IndexedDB.
3. **Lotes de migración:** mantener recibos de lotes separados de recibos de comandos de usuario, en `migrationBatches), con checkpoint y datos del lote en la misma transacción.
4. **Fencing:** token entero monotónico transaccional; validar el token vigente en cada transacción de mantenimiento. Diseñar restauración para que un backup antiguo no resucite un token obsoleto.
5. **Generación:** empezar con contador global `dataGeneration) en el registro de control, incrementado en cada transacción mutante; medir contención antes de fragmentar por dominio.
6. **Canonicalización:** especificación única y versionada, con perfiles de comando y backup.
7. **Backup:** no marcar `V2_FULL) durante migración incompleta; crear perfil de paquete de recuperación independiente.
8. **Ventas de prueba:** propagar la exclusión a modelo de datos y arquitectura funcional antes de que esos documentos puedan usarse como especificación de implementación.

Estas recomendaciones son propuestas de auditoría, no decisiones aprobadas ni autorización para programar.

## 8. Pruebas de integración que faltan

Además de las pruebas individuales IDB/TX/BK/MIG/CON, crear una suite transversal:

| ID | Escenario | Resultado exigido |
|---|---|---|
| XINT-01 | Comando mutante compite con adquisición de mantenimiento | Orden serializado por el mismo store de control; no atraviesa barrera. |
| XINT-02 | Mantenimiento recuperado con fencing token nuevo | Propietario antiguo no puede escribir ni cerrar el mantenimiento nuevo. |
| XINT-03 | Backup durante migración RUNNING | No se etiqueta V2_FULL; produce solo perfil de recuperación permitido o se rechaza. |
| XINT-04 | Restaurar backup antiguo con fencing token previo | El token obsoleto no recupera autoridad. |
| XINT-05 | Misma estructura canónica usada para payload y backup | Vectores de prueba estables y resultados reproducibles por versión. |
| XINT-06 | Store técnico obligatorio ausente en esquema | Apertura/backup/migración fallan de forma explícita; no se declara compatibilidad. |
| XINT-07 | Fuente de backup contiene ventas de prueba | Snapshot preservado; cero ventas/líneas/piezas SOLD reintroducidas en V2 operativo. |
| XINT-08 | Restauración interrumpida durante activación | Base activa íntegra anterior o destino íntegro confirmado; nunca mezcla parcial. |
| XINT-09 | Mensajes BroadcastChannel se pierden durante comandos | IndexedDB y recibos siguen determinando resultado; proyecciones se recuperan por relectura. |
| XINT-10 | Pestaña antigua intenta escribir durante upgrade | Conexión cerrada/bloqueada y escritura rechazada; no mezcla shell/esquema. |
| XINT-11 | Reintento de comando después de restaurar snapshot | Política de recibos evita repetir un efecto ya confirmado o documenta explícitamente el límite de rollback temporal. |
| XINT-12 | Backup incluye auditEvents, commandReceipts y migrationBatches | Manifiesto declara alcance completo y relaciones consistentes. |

## 9. Estado de autorización

- Auditoría cruzada documental: realizada.
- Hallazgos críticos: 3 abiertos.
- Hallazgos altos: 6 abiertos.
- Hallazgos medios: 3 abiertos.
- Código: no modificado.
- `main): no modificado.
- Motor matemático: no modificado.
- Datos locales: no consultados ni modificados.
- Migración/restauración real: no ejecutada.
- Implementación: no autorizada.

**Conclusión:** no avanzar a implementación. Primero cerrar AUD-X-01, AUD-X-02 y AUD-X-03; después resolver los hallazgos altos. La siguiente actividad de mayor valor es crear el Registro Canónico de Stores V2 y actualizar los contratos dependientes desde esa fuente única.

## 10. Registro de cambios

- Auditoría cruzada estática de los cinco diseños técnicos.
- Contraste con modelo de datos, arquitectura funcional y especificación A1.
- Identificados 12 hallazgos: 3 críticos, 6 altos y 3 medios.
- Definidas dependencias, correcciones recomendadas y 12 pruebas transversales.
- No se modificó código ni se autorizaron cambios operativos.
