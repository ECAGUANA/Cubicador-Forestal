# Diseño técnico — Gestor de concurrencia multi-pestaña PWA V2

**Estado:** propuesta de diseño para revisión; no implementada ni aprobada para producción  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2 independiente  
**RCS aplicable:** `RCS-PWA-V2-INDEPENDIENTE` v0.4; los catálogos históricos de migración no definen el alcance de stores de esta instalación. El apartado «Protocolo histórico A3» y la sección 10 (migración V1→V2) se conservan solo como antecedentes históricos y no son protocolos operativos de esta PWA independiente.
**Rama objetivo:** `architecture/pwa-v2-independent`  
**Documentos relacionados:** gestor IndexedDB, gestor de transacciones/idempotencia, gestor de respaldos/restauración, motor de migración V1 → V2 y especificación técnica A1.  
**Restricciones:** no modificar `main`, código de aplicación, `index.html`, motor matemático ni datos locales. Android queda fuera del alcance.

---

## 1. Objetivo

Definir la coordinación entre dos o más pestañas/instancias de la PWA que comparten la misma base IndexedDB. El componente debe impedir que una pestaña obsoleta o una operación concurrente produzca escrituras incompatibles, duplicadas o basadas en información desactualizada.

Debe coordinar:
- ejecución de comandos de negocio;
- invalidación y actualización de proyecciones de interfaz;
- detección de versiones incompatibles del shell o del esquema;
- tareas exclusivas de mantenimiento (restauración, captura consistente de backups, upgrades y reparaciones);
- cierre, suspensión, recuperación y pérdida de comunicación entre pestañas.

**Principio central:** la coordinación entre pestañas mejora la experiencia y evita trabajo redundante, pero la integridad de los datos debe seguir garantizada por transacciones IndexedDB, validaciones dentro de la transacción, control de versiones e idempotencia durable. Ningún mensaje, líder en memoria o API de bloqueo sustituye esas garantías.

## 2. Principios obligatorios

1. **IndexedDB es la autoridad:** el estado confirmado se determina leyendo la base, no por mensajes ni memoria de otra pestaña.
2. **La transacción protege la integridad:** cada comando revalida sus precondiciones y escribe todos sus efectos en una única transacción sobre los stores necesarios.
3. **Idempotencia durable:** todo comando mutante conserva su `commandId` y recibo; un reintento no genera una segunda operación.
4. **Mensajería no autoritativa:** BroadcastChannel y eventos similares notifican cambios, pero no confirman commits ni conceden permisos de escritura.
5. **Sin líder obligatorio para operaciones ordinarias:** no se exige una pestaña líder para registrar cubicaciones, editar piezas, reservar o confirmar ventas. IndexedDB arbitra las transacciones.
6. **Fencing de versiones:** una pestaña con shell/build incompatible, esquema incompatible o estado de mantenimiento no puede iniciar nuevos comandos.
7. **No confiar en relojes:** timestamps no se usan como mecanismo de exclusión, secuencia global o elección de ganador.
8. **Bloqueos acotados:** cualquier exclusión de mantenimiento tiene propietario, token, vencimiento, renovación y recuperación verificables; no puede quedar bloqueada indefinidamente por una pestaña cerrada.
9. **No mutar proyecciones antes del commit:** las vistas se invalidan/actualizan después de la confirmación durable.
10. **Degradación segura:** si no puede comprobarse compatibilidad o estado de mantenimiento, se bloquean escrituras y se permite diagnóstico/lectura segura cuando proceda.
11. **Sin operaciones destructivas automáticas:** perder liderazgo, canal o conexión nunca borra datos ni revierte operaciones confirmadas.
12. **Sin alteración matemática:** el coordinador no recalcula ni transforma resultados del motor.

## 3. Alcance y límites

### 3.1 Responsabilidades

- Identificar cada contexto de pestaña con un `tabId` aleatorio y efímero.
- Detectar otras pestañas cooperantes y sus versiones declaradas.
- Difundir avisos de commit, cambios de esquema y estados de mantenimiento.
- Invalidar proyecciones locales cuando otra pestaña confirma cambios.
- Impedir nuevos comandos desde una pestaña obsoleta o en modo mantenimiento.
- Coordinar tareas que requieren exclusión global o pausa temporal de comandos.
- Recuperarse de pestañas cerradas, suspendidas, congeladas o desconectadas.
- Exponer diagnóstico de compatibilidad, actividad y bloqueos.
- Integrarse con los gestores IndexedDB, transacciones/idempotencia, backup/restauración y migración.

### 3.2 No-responsabilidades

No debe:
- reemplazar transacciones IndexedDB;
- decidir disponibilidad/reserva/venta de una pieza;
- ser el único control contra doble venta;
- almacenar el estado comercial autoritativo en memoria;
- garantizar que un mensaje BroadcastChannel llegue;
- depender de que todas las pestañas estén abiertas o respondan;
- decidir qué backup restaurar ni qué registros migrar;
- modificar el motor matemático;
- purgar locks, recibos, auditoría o datos históricos por heurística.

## 4. Identidades y conceptos

### 4.1 Identificadores

- `installationId`: UUID persistente de instalación, administrado por el gestor IndexedDB.
- `tabId`: UUID aleatorio por contexto de pestaña; cambia al abrir una pestaña nueva.
- `commandId`: UUID estable por intento lógico, administrado por el gestor de transacciones.
- `operationId`: identificador de operación de dominio cuando el contrato del comando lo requiera.
- `maintenanceId`: UUID estable de una tarea de mantenimiento.
- `fencingToken`: token monotónico asignado por IndexedDB al conceder una exclusión de mantenimiento; invalida propietarios anteriores.

No derivar identificadores de huella de hardware, dirección IP, nombre del usuario ni reloj local.

### 4.2 Versiones declaradas

Cada pestaña informa:
- `appBuildId`: identificador inmutable del build;
- `appVersion`: versión legible;
- `schemaId` y `schemaVersion`;
- `protocolVersion`: versión del protocolo de mensajería;
- `installationId`;
- capacidades relevantes del navegador.

La versión del shell no es equivalente a la versión de IndexedDB. Ambas deben validarse.

### 4.3 Estados de una pestaña

Estados conceptuales:
- `STARTING`
- `READY`
- `READ_ONLY`
- `MAINTENANCE_BLOCKED`
- `UPDATE_REQUIRED`
- `CLOSING`
- `CLOSED`
- `INCOMPATIBLE`

Una pestaña no se declara `READY` hasta verificar esquema, modelo activo, protocolo y ausencia de mantenimiento incompatible.

## 5. Arquitectura de coordinación

El diseño usa tres mecanismos con responsabilidades diferentes:

| Mecanismo | Uso | Garantía |
|---|---|---|
| Transacciones IndexedDB | Integridad y arbitraje de escrituras | Autoritativa para datos compartidos |
| BroadcastChannel | Avisos, invalidación de vistas, descubrimiento cooperativo | Mejor esfuerzo; mensajes pueden perderse |
| Web Locks API (si existe) | Reducir trabajo duplicado y coordinar tareas cooperativas | Optimización; no sustituye fencing ni transacciones |

No se exige soporte de Web Locks para mantener integridad. Si la API no existe, falla o la pestaña se cierra, los comandos siguen protegidos por IndexedDB. Las funciones exclusivas deben contar con un protocolo durable de mantenimiento en IndexedDB.

### 5.1 BroadcastChannel

Nombre lógico propuesto: `cf-pwa-v2:<installationId>`.

Mensajes versionados y pequeños. No transmitir snapshots completos, datos de compradores, mediciones ni payloads comerciales. El canal se usa para avisar que algo cambió y que cada pestaña debe releer la fuente autoritativa.

Si BroadcastChannel no está disponible, usar eventos `storage` solo como señal auxiliar cuando sea apropiado; nunca convertir localStorage en almacén transaccional. La aplicación debe seguir funcionando con refresco al recuperar foco/visibilidad y lecturas IndexedDB.

### 5.2 Mensajes permitidos

- `TAB_HELLO`: pestaña inicia presencia.
- `TAB_STATUS`: estado/versiones declaradas.
- `TAB_GOODBYE`: cierre voluntario.
- `COMMAND_COMMITTED`: comando confirmado; incluye commandId, tipo, IDs afectados y generación de datos, no datos sensibles.
- `DATA_INVALIDATE`: proyecciones que deben releerse.
- `MAINTENANCE_REQUESTED`: aviso de próxima ventana de mantenimiento.
- `MAINTENANCE_STARTED`: mantenimiento adquirido y bloqueando nuevos comandos.
- `MAINTENANCE_PROGRESS`: progreso informativo.
- `MAINTENANCE_FINISHED`: mantenimiento concluido; requiere volver a consultar IndexedDB.
- `SCHEMA_UPGRADE_REQUIRED`: aviso de actualización estructural.
- `APP_UPDATE_REQUIRED`: shell/build incompatible.
- `HEARTBEAT`: presencia cooperativa, solo informativa.

Cada mensaje contiene `protocolVersion`, `installationId`, `tabId`, `messageId`, `sentAt` y `type`. El timestamp sirve para diagnóstico, no para decidir autoridad.

Mensajes desconocidos, de otra instalación o con versión de protocolo incompatible se ignoran de forma segura y se registran como diagnóstico no sensible.

## 6. Descubrimiento y presencia de pestañas

Al iniciar:
1. crear `tabId`;
2. abrir canal si está disponible;
3. leer estado de esquema/modelo/mantenimiento desde IndexedDB;
4. emitir `TAB_HELLO` y `TAB_STATUS`;
5. recibir estados de otras pestañas cooperantes;
6. validar compatibilidad local;
7. entrar en `READY`, `READ_ONLY` o estado de bloqueo según resultado.

La lista de pestañas detectadas es aproximada. Una pestaña suspendida puede no enviar heartbeat; una pestaña cerrada abruptamente puede no enviar `TAB_GOODBYE`. Por ello:
- la presencia no se usa como prueba de que una pestaña está activa;
- no se espera a todas las pestañas para ejecutar una venta ordinaria;
- no se considera liberado un bloqueo durable solo porque dejó de recibirse heartbeat;
- los vencimientos se usan únicamente en leases de mantenimiento con fencing token.

## 7. Protocolo de comandos ordinarios

Los comandos ordinarios no requieren elegir líder ni obtener un lock JavaScript global.

Flujo:
1. La UI crea un envelope con `commandId` estable.
2. El coordinador comprueba estado local y compatibilidad declarada.
3. El gestor de transacciones abre una transacción readwrite que incluye obligatoriamente `meta`, `commandReceipts` y todos los stores afectados.
4. Dentro de esa transacción, el handler vuelve a leer registros actuales, verifica versión/estado/precondiciones y valida el estado de mantenimiento.
5. Si el comando es válido, escribe dominio, movimientos, auditoría y recibo idempotente en la misma transacción.
6. IndexedDB confirma o aborta.
7. Solo después de `complete`, la pestaña emite `COMMAND_COMMITTED` / `DATA_INVALIDATE`.
8. Otras pestañas invalidan su proyección y releen IndexedDB.
9. Si el mensaje no llega, cada pestaña relee al recuperar foco, visibilidad o ante una acción del usuario.

### 7.1 Dos pestañas confirman la misma pieza

Caso: pestaña A y pestaña B muestran una pieza como `AVAILABLE) y ambas intentan venderla.

Resultado exigido:
- ambas ejecutan validación dentro de transacciones readwrite con alcance de stores que incluye piezas, órdenes y movimientos;
- IndexedDB serializa las transacciones incompatibles que comparten stores;
- la primera transacción válida confirma el cambio;
- la segunda vuelve a leer estado vigente y encuentra la pieza no disponible/reservada por otra orden;
- la segunda aborta íntegramente, sin venta confirmada ni movimiento parcial;
- el recibo de la primera operación permite recuperar un resultado incierto;
- el mensaje entre pestañas solo refresca la pantalla, no decide quién ganó.

No se acepta una validación previa en UI como protección.

### 7.2 Dos pestañas envían el mismo commandId

Ambas incluyen `commandReceipts` en la transacción readwrite. Una confirma dominio y recibo. La otra, al procesarse sobre el estado durable actualizado, encuentra el recibo:
- fingerprint/tipo/versión iguales: devuelve el resultado previo como replay;
- fingerprint o contrato diferente: aborta con `IDEMPOTENCY_KEY_REUSE_CONFLICT`.

Nunca generar un nuevo commandId para resolver un timeout o respuesta incierta.

### 7.3 Control de versión de entidad

Cuando el usuario abre un formulario de edición, la UI conserva `expectedVersion) o el identificador de versión del registro leído. Al guardar, la transacción compara con la versión actual:
- coincide: aplica cambio y aumenta versión;
- no coincide: aborta con `ENTITY_VERSION_CONFLICT);
- el usuario debe releer y decidir explícitamente si vuelve a aplicar su edición.

No aplicar “last write wins” silencioso a mediciones, reservas, ventas, precios o datos con impacto comercial.

## 8. Generación de datos e invalidación de proyecciones

**Decisión RCS-PWA-V2-INDEPENDIENTE v0.4:** `dataGeneration` es un contador global monotónico almacenado en `meta`. Cada transacción mutante que altere datos cubiertos por snapshot lo incrementa dentro de la misma transacción readwrite que modifica esos datos. No se calcula en memoria ni reemplaza auditoría/recibos. La contención global se medirá en prototipo.

Contrato:
- toda transacción de dominio que modifique datos incrementa generación en la misma transacción;
- el resultado del comando incluye la generación confirmada;
- los mensajes anuncian esa generación;
- la pestaña receptora compara con su generación conocida;
- si hay salto de generación, relee las proyecciones afectadas o realiza una reconciliación amplia;
- nunca reconstruye datos faltantes solo desde mensajes.

Si dos comandos se confirman secuencialmente, cada uno observa/actualiza el marcador dentro de su transacción. No calcular generación en memoria.

**Decisión RCS-PWA-V2-INDEPENDIENTE v0.4:** se adopta contador global monotónico en `meta` para el MVP. Se incrementa atómicamente en toda transacción mutante que altere datos cubiertos por snapshot. Queda pendiente medir contención y coste de invalidación; no queda pendiente la elección global vs por dominio.

## 9. Exclusión de tareas de mantenimiento

Algunas tareas no son comandos ordinarios y necesitan una ventana coordinada:
- restauración productiva;
- backup que requiera pausar escrituras para capturar snapshot consistente;
- upgrade estructural de IndexedDB;
- reparación/reconciliación administrativa que cambie varios stores.

### 9.1 Registro durable de mantenimiento

Proponer en `meta) un registro de mantenimiento (o store dedicado si se requiere historial) con:
- `maintenanceId`;
- `kind`: `MIGRATION`, `RESTORE`, `BACKUP_SNAPSHOT`, `SCHEMA_UPGRADE), `REPAIR`;
- `status`: `REQUESTED`, `ACTIVE`, `COMPLETED`, `ABORTED`, `EXPIRED_REQUIRES_RECOVERY`;
- `ownerTabId`;
- `ownerInstallationId`;
- `fencingToken`;
- `acquiredAt`, `leaseUntil);
- `lastHeartbeatAt);
- `phase) y progreso informativo;
- `sourceFingerprint) o `backupId) cuando aplique.

El registro durable es autoritativo. BroadcastChannel comunica su estado, pero no lo sustituye.

### 9.2 Adquisición

1. Solicitar mantenimiento y avisar a las demás pestañas.
2. Esperar que comandos ya iniciados terminen o aborten; no permitir que se inicien otros nuevos.
3. En una transacción readwrite de `meta), comprobar que no existe mantenimiento activo válido.
4. Asignar `maintenanceId) y un `fencingToken) nuevo monotónico.
5. Confirmar estado `ACTIVE).
6. Solo entonces iniciar la tarea exclusiva.

Toda transacción de comando ordinario debe leer y validar el estado de mantenimiento dentro de su misma transacción. Para cerrar la carrera entre adquisición y comandos:
- el comando verifica que no hay mantenimiento activo y escribe en los mismos stores transaccionales de control requeridos por el protocolo;
- la adquisición de mantenimiento debe coordinarse con un store/registro de control que esté incluido en el alcance de todas las transacciones mutantes;
- ambos caminos deben solaparse sobre ese store para que IndexedDB los serialice.

**Decisión RCS-PWA-V2-INDEPENDIENTE v0.4 adoptada:** `meta` es el store de control compartido. Toda transacción mutante de aplicación incluye `meta` en modo `readwrite`; adquisición, renovación, recuperación y finalización de mantenimiento también escriben `meta`. Ambas rutas se solapan transaccionalmente y IndexedDB arbitra su orden. No se crea `coordination` para el MVP. La corrección de este protocolo debe probarse con transacciones reales; la notificación por BroadcastChannel no sustituye el arbitraje.

El conjunto exacto de stores de cada comando comercial se toma de COM-PWA-V2-001 y de la matriz del gestor de transacciones, alineados con el RCS independiente. Confirmar una venta incluye `sales` y `saleLines`, además de orden, pieza, cálculo, libro de inventario, auditoría y recibo; la concurrencia entre pestañas no puede omitir ninguno de esos stores.

### 9.3 Renovación y fencing

- El propietario renueva `leaseUntil) y heartbeat mediante transacción.
- Cada lote/etapa verifica `maintenanceId) y `fencingToken) antes de escribir.
- Si otra pestaña recupera un lease expirado, incrementa el fencing token.
- El propietario anterior queda invalidado aunque reanude tras suspensión.
- Ninguna escritura de mantenimiento se acepta con token antiguo.
- El reloj local no basta para decidir recuperación: el vencimiento es un mecanismo de disponibilidad, y toda recuperación requiere comprobar estado transaccional y token vigente.
- Las etapas irreversibles no se ejecutan solo porque un lease parece vencido; primero se inspecciona checkpoint y recibos.

### 9.4 Pestaña propietaria cerrada o suspendida

- Si cierra voluntariamente, marca mantenimiento como abortado/completado según fase y libera mediante transacción.
- Si desaparece abruptamente, otra pestaña puede solicitar recuperación tras vencimiento conservador.
- Antes de continuar, revisa checkpoints, recibos de lote y estado de staging.
- Si no puede demostrar seguridad de reanudación, establece `EXPIRED_REQUIRES_RECOVERY) y bloquea escrituras ordinarias hasta diagnóstico.
- No borrar staging ni revertir commits confirmados automáticamente.

### 9.5 Backup consistente

El backup puede solicitar una pausa breve de comandos nuevos, capturar snapshot readonly consistente y liberar la pausa. Hashing, serialización extensa y descarga ocurren fuera de la transacción y, una vez capturado el snapshot consistente, no requieren mantener la exclusión de escritura.

Si se adopta un esquema por `dataGeneration), se puede evaluar captura por lotes; no afirmar consistencia sin demostrar que todas las lecturas corresponden a una misma generación.

### 9.6 Protocolo histórico A3 — NO APLICABLE A LA PWA INDEPENDIENTE

El protocolo de activación A3 usa una base de control separada y una base de dominio destino aislada. No existe transacción IndexedDB atómica entre ambas bases. Por tanto, la coordinación es fail-closed:

- La base de control mantiene el selector/estado de activación y es la autoridad para resolver la base activa al arranque.
- La fuente activa adquiere mantenimiento exclusivo; toda transacción mutante comparte `meta` readwrite con la barrera.
- Antes del cambio del selector, la fuente se marca `RETIRED_READ_ONLY` dentro de una transacción que escribe `meta`. Toda escritura ordinaria valida el estado de base dentro de su misma transacción y queda rechazada después del fencing.
- Las pestañas reciben notificación, terminan/aborten comandos y cierran conexiones. Una pestaña suspendida debe releer el control y cerrar su conexión antigua antes de habilitar operaciones.
- El selector apunta al destino en estado VERIFYING_TARGET; ninguna pestaña escribe todavía. El destino se abre y valida contra schema, migrationId, generación y manifiesto. Se registra un acuse durable de arranque.
- Solo el estado COMMITTED del registro de control habilita operaciones en el destino. La pestaña revalida control y meta antes de cada comando.
- Si el control no puede leerse o el proceso se interrumpe después de retirar la fuente, se bloquean escrituras y se entra en recuperación. No se restaura automáticamente autoridad a la fuente ni se habilita el destino.

BroadcastChannel solo acelera notificaciones; no es barrera ni prueba de cierre. La autoridad durable es el registro de control, combinado con el fencing transaccional de `meta` en cada base. El protocolo requiere prototipo con pestañas suspendidas, crashes y carreras de comandos antes de aprobación.

**Prerequisito de compatibilidad legado:** el shell V1 actualmente instalado no debe presumirse capaz de consultar el registro de control ni de validar `RETIRED_READ_ONLY`. Antes de migración real se requiere una versión puente de PWA/Service Worker que implemente el gate de control. Debe verificarse que no quedan clientes offline, suspendidos o con caché antigua capaces de escribir sin el gate. Si no se puede demostrarlo, la migración se bloquea; BroadcastChannel o un cambio de versión IndexedDB no sustituyen esta garantía.

## 10. Protocolo histórico de migración V1 → V2 — NO APLICABLE

La PWA V2 independiente inicia vacía y no ejecuta migración comercial V1→V2. El contenido restante de esta sección se conserva únicamente como antecedente histórico; no debe implementarse ni ejecutarse.

Condiciones:
- selección explícita de fuente;
- backup original preservado y verificado;
- perfilado read-only;
- `migrationId) estable;
- staging aislado;
- recibos de lote y mapa de procedencia;
- exclusión de ventas de prueba identificadas por el usuario;
- no generar piezas `SOLD) ni stock desde líneas de ventas de prueba;
- preservar snapshots/backups que contengan esos datos, sin reintroducirlos al modelo operativo;
- inventario V2 inicial sin piezas derivadas de ventas de prueba;
- validación independiente y conciliaciones antes de activación.

Durante migración:
1. adquirir mantenimiento con fencing token;
2. bloquear comandos ordinarios;
3. perfilar fuente sin mutarla;
4. preservar snapshot íntegro;
5. convertir solo entidades aprobadas;
6. registrar cada lote en la misma transacción que sus datos;
7. validar y conciliar;
8. activar V2 solo con autorización expresa y commit final;
9. liberar mantenimiento después de confirmar estado final.

Si el proceso se interrumpe, no liberar automáticamente el bloqueo de negocio si la migración quedó en estado ambiguo. Permitir diagnóstico/reanudación controlada.

## 11. Coordinación con IndexedDB y actualizaciones del shell

- Toda pestaña configura `db.onversionchange) y cierra su conexión según contrato del gestor IndexedDB.
- `onblocked) genera aviso visible; no forzar cierre ni borrar datos.
- El coordinador emite `SCHEMA_UPGRADE_REQUIRED) y `APP_UPDATE_REQUIRED) cuando corresponda.
- Antes de cada comando, el coordinador verifica que el contexto local siga habilitado; la transacción verifica nuevamente estado de esquema/modelo/mantenimiento.
- Si el shell cambia mientras una pestaña está abierta, esa pestaña entra en `UPDATE_REQUIRED) cuando detecta incompatibilidad y bloquea escrituras.
- El Service Worker no debe activar un shell incompatible con la base sin protocolo de actualización. La compatibilidad entre shell, motor y esquema debe probarse como conjunto.
- No confiar exclusivamente en `controllerchange), `visibilitychange) o mensajes; la verificación de compatibilidad se repite antes de habilitar escrituras y después de recuperar foco.

## 12. Pérdida de canal, suspensión y recuperación

| Situación | Conducta exigida |
|---|---|
| BroadcastChannel no disponible | Operación normal con IndexedDB; refresco al recuperar foco/visibilidad. |
| Mensaje perdido | Releer generación y datos desde IndexedDB. |
| Mensaje duplicado | Ignorar por `messageId) o tratar como invalidación idempotente. |
| Mensaje fuera de orden | Comparar generación durable; no usar orden de llegada. |
| Pestaña suspendida | Al reanudarse, verificar build, esquema, mantenimiento y generación antes de habilitar comandos. |
| Pestaña cerrada abruptamente | No depender de `TAB_GOODBYE); resolver por transacciones/leases. |
| Pérdida de IndexedDB | Bloquear escrituras; no cambiar a localStorage. |
| Error de lectura de meta | Estado desconocido; modo diagnóstico, no escrituras. |
| Pestaña obsoleta | `UPDATE_REQUIRED); recargar después de cerrar conexión. |
| Lease expirado | Inspeccionar fencing token, checkpoints y recibos antes de recuperar. |
| Dos tareas solicitan mantenimiento | Una obtiene token vigente; la otra recibe `MAINTENANCE_BUSY). |

## 13. Errores normalizados

| Código | Significado |
|---|---|
| `TAB_PROTOCOL_INCOMPATIBLE` | Protocolo de coordinación incompatible. |
| `APP_BUILD_INCOMPATIBLE` | Shell/build no compatible con el estado compartido. |
| `SCHEMA_UPGRADE_REQUIRED` | Esquema requiere actualización controlada. |
| `MAINTENANCE_BUSY` | Existe tarea exclusiva activa. |
| `MAINTENANCE_LEASE_EXPIRED` | Lease vencido; requiere inspección antes de recuperar. |
| `MAINTENANCE_FENCED_OUT` | Propietario/token antiguo no puede escribir. |
| `MAINTENANCE_STATE_UNKNOWN` | No se pudo verificar el registro durable. |
| `ENTITY_VERSION_CONFLICT` | Registro cambió desde que se abrió el formulario. |
| `INVENTORY_CONFLICT` | Pieza dejó de cumplir disponibilidad/reserva. |
| `IDEMPOTENCY_KEY_REUSE_CONFLICT` | Mismo commandId con payload/contrato distinto. |
| `TAB_UPDATE_REQUIRED` | Pestaña debe actualizarse antes de operar. |
| `COORDINATION_UNAVAILABLE` | No se pudo verificar el protocolo/estado; escrituras bloqueadas. |

Los errores incluyen etapa, tabId, commandId/maintenanceId cuando existan y diagnóstico no sensible. No incluir payload comercial completo.

## 14. Contratos de API propuestos

| Método | Responsabilidad |
|---|---|
| `startTabCoordinator()` | Inicializar tabId, canal, estado y compatibilidad. |
| `getCoordinationStatus()` | Devolver pestañas observadas, build, esquema, generación y mantenimiento. |
| `assertWriteAllowed()` | Verificar estado local; la transacción debe revalidar mantenimiento/versiones. |
| `publishCommittedCommand(result)` | Notificar después de commit confirmado. |
| `subscribeToInvalidations(handler)` | Invalidar/releer proyecciones. |
| `requestMaintenance(kind, options)` | Solicitar exclusión durable y fencing token. |
| `renewMaintenance(maintenanceId, fencingToken)` | Renovar lease vigente. |
| `assertMaintenanceOwnership(maintenanceId, fencingToken)` | Verificar propietario antes de cada lote/etapa. |
| `completeMaintenance(maintenanceId, fencingToken)` | Cerrar tarea exclusiva tras validar resultado. |
| `abortMaintenance(maintenanceId, fencingToken, reason)` | Marcar aborto sin borrar evidencia/staging. |
| `recoverExpiredMaintenance(maintenanceId)` | Inspeccionar estado y recuperar con token nuevo o bloquear para diagnóstico. |
| `handleVersionChange(event)` | Cerrar conexión y bloquear pestaña obsoleta. |
| `refreshSharedState()` | Releer meta/generación y reconstruir proyecciones. |
| `stopTabCoordinator()` | Cerrar canal, liberar recursos y emitir cierre voluntario. |

Son contratos conceptuales; los nombres finales pueden variar, pero las garantías no.

## 15. Invariantes verificables

1. Una pestaña no escribe si build, esquema o modelo activo son incompatibles.
2. BroadcastChannel nunca se considera prueba de commit.
3. Cada comando revalida precondiciones dentro de su transacción.
4. Dos ventas concurrentes sobre la misma pieza no pueden producir dos salidas confirmadas.
5. Un mismo commandId y fingerprint produce un solo efecto durable.
6. Un mismo commandId con payload diferente se rechaza.
7. Los cambios de proyección ocurren después del commit.
8. La pérdida del canal no compromete integridad.
9. El cierre abrupto de una pestaña no deja un lock ordinario permanente.
10. Solo un fencing token vigente puede ejecutar mantenimiento.
11. Un propietario anterior no puede continuar tras perder su fencing token.
12. La adquisición de mantenimiento se serializa con los comandos mutantes mediante store de control compartido.
13. Ninguna restauración/migración se ejecuta concurrentemente con comandos de negocio.
14. Una pestaña suspendida verifica compatibilidad y generación antes de reanudar.
15. Las ventas de prueba excluidas no generan piezas SOLD ni stock V2.
16. No se usa localStorage como árbitro ni fallback transaccional.
17. No se modifica el motor matemático.

## 16. Pruebas de aceptación

Las pruebas se ejecutarán en navegadores/dispositivos objetivo con IndexedDB real y al menos dos pestañas independientes.

| ID | Escenario | Resultado exigido |
|---|---|---|
| CON-01 | Dos pestañas abren la misma instalación | Ambas detectan estado compatible y pueden operar. |
| CON-02 | A y B muestran AVAILABLE; ambas confirman venta de la misma pieza | Solo una confirma; la otra aborta por INVENTORY_CONFLICT. |
| CON-03 | Dos pestañas envían mismo commandId y fingerprint | Un solo efecto; la segunda recibe replay. |
| CON-04 | Mismo commandId con payload distinto | Rechazo IDEMPOTENCY_KEY_REUSE_CONFLICT. |
| CON-05 | A confirma comando y mensaje se pierde | B detecta generación distinta y relee IndexedDB. |
| CON-06 | Mensajes duplicados/fuera de orden | Sin doble aplicación; generación durable prevalece. |
| CON-07 | Una pestaña queda suspendida y vuelve | Verifica build/esquema/mantenimiento/generación antes de escribir. |
| CON-08 | Pestaña antigua recibe versionchange | Cierra conexión y bloquea nuevos comandos. |
| CON-09 | Shell/build incompatible permanece abierto | Entra UPDATE_REQUIRED y no escribe. |
| CON-10 | BroadcastChannel no soportado | Integridad preservada; refresco por relectura. |
| CON-11 | Dos pestañas solicitan mantenimiento simultáneamente | Solo una adquiere fencing token vigente. |
| CON-12 | Comando inicia mientras mantenimiento intenta adquirirse | La serialización por store de control produce orden inequívoco; no hay escritura que atraviese la barrera. |
| CON-13 | Propietario de mantenimiento cierra antes de completar | Lease/checkpoint permiten recuperación controlada; no se borra staging. |
| CON-14 | Propietario antiguo reanuda después de que otro obtuvo token nuevo | Escritura rechazada MAINTENANCE_FENCED_OUT. |
| CON-15 | Lease expira pero tarea estaba suspendida | No hay recuperación ciega; se inspeccionan token, checkpoint y recibos. |
| CON-16 | Backup solicita snapshot mientras existen comandos | Nuevos comandos se pausan; snapshot es consistente; se reanudan después de captura. |
| CON-17 | Restauración activa mantenimiento | Comandos de negocio bloqueados hasta validación y habilitación segura. |
| CON-18 | Restauración productiva compite con otra tarea de mantenimiento | Una sola tarea exclusiva; la otra recibe MAINTENANCE_BUSY. |
| CON-19 | IndexedDB no puede leerse | Escrituras bloqueadas; no fallback localStorage. |
| CON-20 | Generación cambia durante sesión de edición | Vista se invalida; expectedVersion detecta conflicto al guardar. |
| CON-21 | Dos pestañas crean piezas distintas simultáneamente | Ambas pueden confirmar sin conflicto artificial ni pérdida. |
| CON-22 | Cierre abrupto después del commit antes de respuesta | Recuperación por commandId devuelve recibo confirmado. |
| CON-23 | Cierre abrupto antes del commit | Sin recibo ni cambios parciales; mismo commandId puede reintentarse. |
| CON-24 | Visor recibe JSON histórico con ventas de prueba | El visor las muestra como datos históricos/no operativos; no crea ventas, líneas, piezas ni movimientos V2. |
| CON-25 | Pestaña recupera foco después de actualización del Service Worker | Revalida shell/esquema; no mezcla versiones incompatibles. |

Criterio: todas las pruebas críticas CON-02, CON-03, CON-08, CON-11 a CON-18 y CON-22 a CON-25 deben pasar con evidencia reproducible. También deben ejecutarse pruebas de estrés con ráfagas de comandos concurrentes y cierres/suspensiones inducidos.

## 17. Riesgos y decisiones pendientes

1. **Store de control compartido — DECISIÓN DOCUMENTAL RESUELTA EN RCS-PWA-V2-INDEPENDIENTE v0.4:** usar `meta` en todas las transacciones mutantes y en mantenimiento; demostrar solapamiento transaccional real en prototipo.
2. **Fencing monotónico:** definir cómo incrementar token de manera segura y atómica, incluso tras restauración/recuperación.
3. **Lease y reloj:** definir duración/renovación y política ante reloj atrasado/adelantado. El lease nunca sustituye inspección y fencing.
4. **dataGeneration — RESUELTO PARA MVP EN RCS-PWA-V2-INDEPENDIENTE v0.4:** contador global en `meta`; medir coste de contención y demostrar cobertura de todas las mutaciones.
5. **Web Locks:** comprobar soporte en navegadores objetivo; mantener fallback correcto sin esa API.
6. **Shell/Service Worker:** fijar matriz de compatibilidad entre appBuildId, protocolo y schemaVersion.
7. **Volumen:** medir frecuencia de mensajes, refrescos y coste de invalidación global.
8. **Backup snapshot:** probar transacción readonly común y alternativa por generación con el volumen máximo esperado.
9. **Mantenimiento interrumpido:** definir política operativa de diagnóstico cuando staging/checkpoints no permiten reanudar con certeza.
10. **Multi-dispositivo:** este diseño coordina pestañas que comparten una misma base local; no coordina teléfonos/PC distintos ni sincroniza datos por internet.

No se autoriza implementación hasta cerrar las decisiones 1–4 y validar prototipos de IndexedDB/Web Locks en navegadores objetivo.

## 18. Criterio de salida y autorización

El diseño estará listo para aprobación cuando:
- el store de control compartido y el mecanismo de fencing estén definidos;
- la matriz de compatibilidad shell/protocolo/esquema esté aprobada;
- las reglas de invalidación y recuperación estén especificadas;
- las interfaces con los otros cuatro componentes no se contradigan;
- las pruebas CON-01 a CON-25 sean ejecutables y pasen en entorno de prueba;
- exista evidencia de concurrencia real de dos o más pestañas;
- las pruebas de mantenimiento, backup y restauración no dejen locks permanentes ni estados ambiguos;
- se confirme que las ventas de prueba eliminadas/excluidas no se convierten en stock V2.

**Este documento no autoriza implementación, migración ni restauración real.** No modifica código, datos locales, `main) ni el motor matemático. Cualquier implementación requerirá aprobación expresa posterior.

## 19. Registro de cambios

- Diseño inicial del gestor de concurrencia multi-pestaña.
- Se separa coordinación informativa (BroadcastChannel) de integridad transaccional (IndexedDB).
- Se definen fencing tokens y mantenimiento exclusivo para migración, backup, restauración y upgrades.
- Se añaden 25 pruebas de aceptación CON-01 a CON-25.
- Se incorpora la exclusión de ventas de prueba confirmada por el usuario.
- No se modifica código ni el motor matemático.
