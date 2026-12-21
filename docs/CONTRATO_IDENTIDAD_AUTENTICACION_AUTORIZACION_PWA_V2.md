# Contrato de identidad, autenticación y autorización — Cubicador Forestal PWA V2

**Identificador:** IAM-PWA-V2-001  
**Versión:** 0.7  
**Estado:** PROPUESTA NORMATIVA — decisiones funcionales aprobadas, incluido identificador de acceso y aceptación del límite offline RCS-N14; propuesta de persistencia IAM y atribución incorporadas en RCS 1.2; perfil criptográfico, recuperación y auditoría pendientes  
**Rama:** architecture/pwa-v2-independent  
**Ámbito:** PWA V2 independiente. No aplica al proyecto Android.

## 1. Propósito y alcance

Definir identidad individual, autenticación local compatible con operación offline y autorización por permisos para el MVP de Cubicador Forestal PWA V2.

La aprobación de este contrato no autoriza implementación, creación de stores, migraciones ni cambios de código. La estructura persistente, los algoritmos concretos de credenciales, los índices y las transacciones deben reconciliarse con el Registro Canónico de Stores (RCS) y los contratos COM, INV y RET antes de su aprobación técnica.

## 2. Decisiones aprobadas

1. La autenticación individual y la autorización por roles forman parte del MVP.
2. La autenticación inicial debe funcionar localmente y sin conexión.
3. Cada persona tendrá una identidad propia; se prohíben cuentas compartidas para operaciones de negocio.
4. Cada comando mutante debe quedar atribuido a un usuario autenticado y a la instalación que lo ejecutó.
5. Se aprueban cinco perfiles funcionales iniciales: Propietario, Administrador, Comercial, Inventario y Auditor.
6. La separación de responsabilidades de RET-PWA-V2-001 es obligatoria.
7. La autorización local no se presentará como identidad verificada por servidor ni como protección inviolable frente a quien controle el dispositivo.
8. La autorización se deniega por defecto cuando no exista permiso explícito.
9. El Auditor es de solo lectura.
10. El contrato no autoriza por sí solo incorporar un store `users` ni modificar el RCS.
11. El primer inicio de una instalación nueva debe ejecutar un bootstrap guiado para crear la primera cuenta OWNER.
12. Al completarse el bootstrap, queda cerrado el registro público/inicial de propietarios y no puede volver a habilitarse mediante el flujo ordinario.
13. Las cuentas posteriores solo pueden ser creadas y administradas por una identidad OWNER autorizada, con atribución y auditoría. La asignación del rol OWNER también queda reservada a OWNER.
14. El bootstrap y el cierre del registro público son decisiones funcionales; su persistencia, atomicidad y recuperación quedan pendientes de diseño técnico.
15. El identificador de acceso será un nombre de usuario (`loginId`) único e independiente del nombre personal visible.
16. La unicidad del `loginId` se evaluará ignorando espacios iniciales/finales y diferencias entre mayúsculas y minúsculas. El cambio de `loginId` no será libre: requerirá un procedimiento autorizado, autenticado, auditado y definido técnicamente.

## 3. Principios de identidad

- **Identidad individual:** cada cuenta corresponde a una persona y tiene un identificador estable e inmutable.
- **Identificador de acceso:** cada cuenta tiene un `loginId` único, independiente del nombre visible; su comparación ignora espacios iniciales/finales y diferencias entre mayúsculas/minúsculas. Su modificación solo se permite mediante procedimiento autorizado y auditado.
- **No compartir credenciales:** las cuentas no pueden ser utilizadas por varias personas.
- **Autoría verificable dentro de la instalación:** los eventos guardan el identificador de usuario autenticado; no basta un nombre escrito libremente.
- **Instalación identificada:** se conserva installationId como contexto adicional, no como sustituto del usuario.
- **Trazabilidad histórica:** los eventos conservan el identificador de usuario aunque la cuenta sea desactivada; no se reasignan eventos pasados a otra persona.
- **Denegación por defecto:** una acción sin permiso explícito se rechaza.

## 4. Perfiles funcionales iniciales

Los perfiles son agrupaciones de permisos. La autorización efectiva debe evaluarse por permiso y contexto, no únicamente por el nombre del rol.

| Perfil | Responsabilidad |
|---|---|
| OWNER — Propietario | Administración general y autorizaciones críticas. |
| ADMIN — Administrador | Gestión operativa, configuración y administración ordinaria de usuarios/permisos dentro de límites definidos. |
| COMMERCIAL — Comercial | Gestión de órdenes y confirmación comercial de ventas. |
| INVENTORY — Inventario | Recepción, inspección, restitución de custodia y operaciones de inventario autorizadas. |
| AUDITOR — Auditor | Consulta de operaciones, evidencias e historial; sin mutaciones ni aprobaciones. |

Los nombres canónicos anteriores son propuestas de identificadores de rol. La cardinalidad múltiple por usuario y la unión explícita de permisos ya están aprobadas funcionalmente; la matriz atómica completa y su diseño técnico siguen pendientes de aprobación.

## 5. Separación de responsabilidades

### 5.1 Confirmación de venta

El usuario que ejecuta la confirmación comercial queda registrado como actor de la venta y de la transferencia de custodia al comprador.

### 5.2 Restitución de custodia o devolución

La recepción y verificación debe ejecutarla una identidad distinta de la que confirmó la venta correspondiente. El sistema debe comparar identificadores de usuario, no nombres visibles ni etiquetas ingresadas manualmente.

La misma regla aplica a cancelación de venta confirmada con reingreso y devolución física posterior a la transferencia de custodia.

### 5.3 Excepción por falta de personal

Cuando no sea posible la separación ordinaria:

- la excepción requiere autorización independiente, previa y trazable;
- quien autoriza debe ser una identidad distinta de quien confirmó la venta;
- la autorización debe identificar la venta, piezas afectadas, motivo y alcance;
- debe adjuntarse evidencia reforzada de identidad, ubicación, condición y restitución;
- la operación y la excepción deben quedar vinculadas en auditoría;
- sin autorización válida, el reingreso a AVAILABLE se bloquea.

El contrato técnico deberá precisar cómo se garantiza la independencia de la autorización y cómo se evita reutilizar una aprobación para otras piezas u operaciones.

## 6. Catálogo y matriz de permisos atómicos — propuesta

La autorización se evalúa mediante permisos explícitos y contexto de la operación. La pertenencia a un rol no debe sustituir las validaciones de dominio ni las restricciones de separación de responsabilidades.

### 6.1 Catálogo de permisos

| Código | Permiso | Alcance |
|---|---|---|
| IAM-P01 | `catalog.read` | Consultar especies, clientes y catálogos operativos. |
| IAM-P02 | `reports.read` | Consultar reportes y paneles. |
| IAM-P03 | `audit.read` | Consultar historial, eventos y evidencias disponibles. |
| IAM-P04 | `species.manage` | Crear, editar y desactivar especies conforme a sus referencias. |
| IAM-P05 | `clients.manage` | Crear, editar y desactivar clientes. |
| IAM-P06 | `orders.create` | Crear órdenes. |
| IAM-P07 | `orders.edit` | Editar órdenes que todavía admitan cambios. |
| IAM-P08 | `orders.cancel` | Cancelar órdenes y liberar reservas conforme a COM/INV. |
| IAM-P09 | `orders.reserve` | Reservar explícitamente piezas para una orden. |
| IAM-P10 | `orders.release` | Liberar reservas válidas. |
| IAM-P11 | `sales.confirm` | Confirmar comercialmente una orden y transferir custodia. |
| IAM-P12 | `inventory.receive` | Registrar recepción/alta de piezas mediante el flujo autorizado. |
| IAM-P13 | `inventory.adjust` | Registrar ajustes de inventario autorizados, con causa y evidencia. |
| IAM-P14 | `inventory.void` | Registrar baja lógica/VOID conforme al contrato de inventario. |
| IAM-P15 | `returns.receive_verify` | Recibir, identificar e inspeccionar una pieza cuya custodia se restituye. |
| IAM-P16 | `returns.exception.authorize` | Autorizar previamente una excepción a la separación ordinaria de funciones. |
| IAM-P17 | `users.manage` | Crear, editar y desactivar cuentas, sin alterar autoría histórica. |
| IAM-P18 | `roles.assign` | Asignar roles dentro de los límites permitidos. |
| IAM-P19 | `security.configure` | Administrar parámetros de seguridad no secretos y políticas locales aprobadas. |
| IAM-P20 | `backup.manage` | Ejecutar y administrar procedimientos autorizados de backup/restauración. |

No existe permiso para editar, borrar, sustituir ni reescribir eventos históricos de auditoría. Las correcciones se registran como nuevos eventos.

### 6.2 Asignación preliminar por rol

Leyenda: **Sí** = concedido por defecto; **Cond.** = solo con autorización explícita y límites adicionales; **No** = no concedido por defecto.

| Permiso | OWNER | ADMIN | COMMERCIAL | INVENTORY | AUDITOR |
|---|---:|---:|---:|---:|---:|
| `catalog.read` | Sí | Sí | Sí | Sí | Sí |
| `reports.read` | Sí | Sí | Sí | Sí | Sí |
| `audit.read` | Sí | Sí | Cond. | Cond. | Sí |
| `species.manage` | Sí | Sí | No | No | No |
| `clients.manage` | Sí | Sí | Sí | No | No |
| `orders.create` | Sí | Sí | Sí | No | No |
| `orders.edit` | Sí | Sí | Sí | No | No |
| `orders.cancel` | Sí | Sí | Sí | No | No |
| `orders.reserve` | Sí | Sí | Sí | No | No |
| `orders.release` | Sí | Sí | Sí | No | No |
| `sales.confirm` | Sí | No | Sí | No | No |
| `inventory.receive` | Sí | Sí | No | Sí | No |
| `inventory.adjust` | Sí | Sí | No | Sí | No |
| `inventory.void` | Sí | Cond. | No | Cond. | No |
| `returns.receive_verify` | Cond. | Cond. | No | Sí | No |
| `returns.exception.authorize` | Sí | Cond. | No | No | No |
| `users.manage` | Sí | No | No | No | No |
| `roles.assign` | Sí | No | No | No | No |
| `security.configure` | Sí | Cond. | No | No | No |
| `backup.manage` | Sí | Cond. | No | No | No |

Condiciones mínimas:
- ADMIN no puede crear, modificar ni administrar cuentas de usuario, asignar roles, crear/modificar/asignar el rol OWNER, elevar sus propios permisos ni conceder permisos que no posee.
- Solo una identidad OWNER autorizada puede crear, administrar, activar, desactivar o modificar las cuentas posteriores al bootstrap y asignar o retirar roles, incluido OWNER, siempre con registro de actor y auditoría.
- El cierre del registro público impide crear cuentas OWNER mediante registro libre o repetir el asistente inicial; no impide que un OWNER autorizado cree posteriormente otra cuenta y le asigne el rol OWNER conforme a la política de autorización.
- Las acciones `inventory.void` y `returns.receive_verify` requieren motivo, validaciones de dominio y auditoría; la concesión del permiso no omite esos controles.
- El permiso `returns.exception.authorize` exige una identidad distinta de quien confirmó la venta. El autorizador tampoco puede ser el mismo usuario que pretende aprobar su propia restitución.
- La capacidad de OWNER o ADMIN no permite autoaprobar una restitución ni modificar/borrar auditoría.
- AUDITOR conserva acceso de lectura; no recibe permisos mutantes ni de aprobación.
- Las capacidades condicionales deben concederse de forma explícita y registrarse. No se interpretan como concesiones automáticas.

### 6.3 Restricciones contextuales obligatorias

1. El usuario que confirmó una venta no puede ejecutar `returns.receive_verify` para ninguna pieza de esa misma venta.
2. La excepción a la separación debe autorizarse antes del reingreso y vincularse a una venta y a piezas concretas; no es un permiso reutilizable o genérico.
3. El autorizador de la excepción debe ser distinto del confirmador. La autorización no reemplaza la recepción/verificación física ni la evidencia reforzada.
4. La comprobación se realiza en la capa de dominio/transacción, no solo ocultando botones en la interfaz.
5. Los permisos se deniegan por defecto si falta identidad autenticada, permiso explícito, referencia válida o contexto suficiente.
6. Un cambio de rol o desactivación no modifica eventos históricos ni invalida la atribución original.

### 6.4 Cardinalidad de roles — decisión funcional aprobada

Un usuario puede tener uno o varios roles simultáneamente. Los permisos efectivos resultan de la unión explícita de los permisos concedidos por sus roles asignados.

Condiciones obligatorias:

1. La asignación de cada rol debe ser explícita, trazable y revisable.
2. Un usuario no puede asignarse roles a sí mismo ni elevar sus propios permisos.
3. La acumulación de roles no crea identidades distintas ni elimina restricciones contextuales.
4. Una persona con roles COMMERCIAL e INVENTORY sigue siendo una sola identidad y no puede confirmar y verificar la restitución de la misma venta.
5. La separación de responsabilidades se comprueba por identificador individual de usuario, no por rol, nombre visible ni sesión.
6. La retirada o modificación de roles afecta autorizaciones futuras conforme a la política de sesiones; no reescribe la autoría histórica.

**Estado:** cardinalidad múltiple aprobada funcionalmente por el usuario; diseño de persistencia, ciclo de vida de sesiones y controles técnicos pendientes.

### 6.5 Bootstrap inicial y cierre del registro público — decisión funcional aprobada

1. En una instalación nueva y sin configuración de identidad previa, el primer inicio presenta un asistente de configuración inicial.
2. El asistente permite crear la primera cuenta individual con rol `OWNER`.
3. La instalación no debe considerarse operativa para comandos de negocio hasta completar y validar el bootstrap.
4. La creación de la primera cuenta y el cambio del estado de bootstrap deben confirmarse como una sola operación lógica atómica; no debe existir un estado parcial que permita operar sin propietario o crear propietarios repetidos.
5. Una vez confirmado el bootstrap, el registro público/inicial de propietarios queda cerrado de forma permanente para el flujo ordinario. El asistente de primer propietario no vuelve a aparecer en una instalación ya configurada.
6. Después del bootstrap, solo una identidad `OWNER` autorizada puede crear y administrar cuentas posteriores y asignar roles conforme a los permisos y límites aprobados. No existe auto-registro ni autoasignación de roles.
7. La política no impone un único OWNER de por vida: un OWNER autorizado puede crear otra cuenta y asignarle OWNER si está autorizado para ello.
8. Si sobreviven datos o marcadores que indiquen un bootstrap previo, la pérdida, eliminación parcial o corrupción de la base no debe interpretarse como autorización para repetirlo: se debe entrar en recuperación fail-closed. Sin embargo, la eliminación total de IndexedDB y de todos los marcadores del mismo origen es indistinguible, para una PWA puramente offline, de una instalación nueva; esta limitación queda abierta en RCS-N14 y no puede prometerse una detección absoluta sin un ancla de confianza externa o preaprovisionada.
9. La marca local de bootstrap no es inviolable frente a quien controla el dispositivo o puede borrar/modificar el almacenamiento del navegador. Esta limitación debe declararse; no se puede prometer un bloqueo criptográficamente irreversible sin una autoridad externa o mecanismo de recuperación confiable.

**Estado:** procedimiento de bootstrap y cierre del registro público aprobados funcionalmente por el usuario. Persistencia, atomicidad, recuperación y controles técnicos pendientes.

## 7. Autenticación local y operación offline

La solución debe permitir iniciar sesión sin conexión en la instalación autorizada. El diseño técnico deberá especificar:

- almacenamiento seguro de verificadores de credenciales, nunca contraseñas en texto plano;
- derivación de claves mediante una función resistente y parámetros versionados;
- protección contra intentos repetidos, limitación de frecuencia y bloqueo recuperable;
- cierre de sesión y bloqueo por inactividad;
- cambio y recuperación de credenciales con un procedimiento explícito;
- alta, desactivación y reactivación de usuarios;
- tratamiento de sesiones abiertas y cambios de permisos;
- comportamiento ante pérdida, reinstalación o restauración de la base;
- protección de secretos y separación entre credenciales y datos de negocio.

No se fija aquí un algoritmo, parámetros criptográficos ni mecanismo de recuperación definitivo. Deben seleccionarse y probarse en el diseño técnico, utilizando capacidades criptográficas mantenidas por la plataforma cuando corresponda. La propuesta de persistencia separa el perfil de usuario (`users`) del verificador (`userCredentials`) y las asignaciones (`userRoleAssignments`); el detalle está en RCS-PWA-V2-INDEPENDIENTE §5.14–5.16 y sigue sin aprobación técnica.

## 8. Límites de seguridad de autenticación local

La autenticación local permite control operativo entre usuarios de una instalación, pero no ofrece por sí sola:

- verificación externa de la identidad civil de una persona;
- revocación remota inmediata;
- sincronización de permisos entre dispositivos;
- protección completa frente al propietario del dispositivo o a quien pueda modificar el navegador, almacenamiento local o código;
- evidencia no repudiable equivalente a una firma digital respaldada por infraestructura confiable.

Por tanto, la aplicación debe declarar este límite y no presentar sus registros locales como prueba criptográfica inviolable. Si posteriormente se requiere identidad central, multi-dispositivo o revocación remota, deberá aprobarse una arquitectura de servidor y sincronización separada.

## 9. Auditoría y atribución

Toda operación mutante debe conservar, como mínimo:

- actorUserId;
- installationId;
- fecha/hora;
- tipo de comando y entidad afectada;
- resultado;
- identificador de comando/recibo cuando corresponda.

Para restitución de custodia y excepciones deben conservarse además los identificadores del confirmador original, receptor/verificador y autorizador de excepción, cuando aplique, junto con motivo y referencias de evidencia.

Los eventos históricos no se reescriben al desactivar usuarios. No se permite borrar o alterar eventos de auditoría mediante funciones ordinarias de administración.

## 10. Temas pendientes de diseño técnico

1. Matriz completa de permisos atómicos y restricciones contextuales.
2. Cardinalidad de roles por usuario y política de combinación de roles.
3. Implementar técnicamente el bootstrap del primer OWNER, el cierre del registro público, la administración posterior exclusiva por OWNER autorizado y la recuperación de acceso sin reabrir el bootstrap.
4. Modelo de credenciales, derivación, parámetros y almacenamiento.
5. Política de bloqueo, intentos, sesión e inactividad.
6. Cambio, desactivación y recuperación de usuarios.
7. Semántica de autenticación al restaurar un backup en otra instalación.
8. Atribución de operaciones cuando una sesión expira durante un comando.
9. Modelo de autorización de excepciones y prevención de reutilización.
10. Validar la propuesta de persistencia `users`, `userCredentials`, `userRoleAssignments` y los registros `identityBootstrap`/`identitySecurity` en `meta`, conforme a RCS §5.14–5.16.
11. Precisar la normalización técnica del `loginId` para comparación insensible a mayúsculas/minúsculas, preservando la regla aprobada de recorte de espacios iniciales/finales; definir gramática, caracteres admitidos y tratamiento Unicode sin alterar el criterio funcional aprobado.
12. Seleccionar y probar el perfil criptográfico de credenciales, límites de intentos, bloqueo y recuperación.
13. Definir invalidación de sesiones locales entre pestañas mediante `authGeneration`, y los controles de reautenticación.
14. Incorporar en diseño, interfaz y documentación la limitación RCS-N14 aceptada: el borrado total del origen no puede detectarse desde una PWA puramente offline; no prometer protección absoluta.
15. Pruebas de manipulación local, permisos, concurrencia y separación de responsabilidades.


### 10.1 Propuesta técnica de persistencia (pendiente de aprobación)

La propuesta de RCS 1.0 separa tres responsabilidades:

- `users`: identidad, `loginId` único e independiente del nombre visible, nombre visible y estado de cuenta. La unicidad se evalúa sobre el identificador normalizado según la regla funcional aprobada: recorte de espacios iniciales/finales y comparación sin distinguir mayúsculas/minúsculas.
- `userCredentials`: verificador derivado, salt, versión/parámetros del mecanismo de derivación y contadores/bloqueo de intentos.
- `userRoleAssignments`: asignaciones explícitas de roles con estado ACTIVE/REVOKED y atribución de quién asignó/revocó.

El estado de bootstrap y el control de invalidación se ubican como registros singleton en `meta`:
- `identityBootstrap`: `NOT_STARTED`, `COMPLETED` o `RECOVERY_REQUIRED`, con referencia al primer OWNER y al comando de bootstrap.
- `identitySecurity`: `authGeneration`, incrementado al cambiar cuentas, credenciales o roles.

No se propone un store durable de sesiones. Las sesiones permanecen en memoria; tras recarga se requiere autenticación. Las pestañas deben detectar cambios de `authGeneration` y reautenticar antes de comandos protegidos. La validación final de generación y permisos debe ocurrir dentro de la transacción del comando, no solo en la interfaz.

La primera cuenta OWNER se crea mediante una transacción que incluye `meta`, `users`, `userCredentials`, `userRoleAssignments`, `auditEvents` y `commandReceipts`. La transacción verifica que el bootstrap esté en `NOT_STARTED`, crea la identidad y su credencial, asigna OWNER, cierra el bootstrap y registra auditoría/recibo. Si cualquier paso falla, no debe quedar una cuenta parcial ni habilitarse el sistema.

Las cuentas posteriores se crean o administran únicamente mediante comandos autorizados por una identidad OWNER. La asignación/revocación de roles conserva auditoría, impide autoasignación y evita dejar la instalación sin al menos un OWNER activo. El detalle de stores, campos, índices y pruebas está en RCS §5.14–5.16 y §7. La propuesta también incluye `actorUserId` en `auditEvents` y `commandReceipts`, y `createdByUserId` en `inventoryOperations`; su propagación integral sigue sujeta a RCS-N06 y auditoría cruzada.

Esta sección es una propuesta técnica para revisión; no aprueba stores, parámetros criptográficos, implementación ni congelación del esquema.

## 11. Pruebas de aceptación propuestas

| ID | Escenario | Resultado esperado |
|---|---|---|
| IAM-T01 | Crear dos usuarios distintos | Cada uno recibe identidad estable distinta. |
| IAM-T02 | Intentar ejecutar una mutación sin sesión | Rechazo. |
| IAM-T03 | Usuario sin permiso intenta confirmar venta | Rechazo. |
| IAM-T04 | Auditor intenta mutar o aprobar | Rechazo. |
| IAM-T05 | Confirmador intenta verificar restitución de su propia venta | Rechazo. |
| IAM-T06 | Otro usuario autorizado verifica restitución | Permitido si cumple RET e INV. |
| IAM-T07 | Excepción sin autorización independiente | Rechazo; pieza no disponible. |
| IAM-T08 | Excepción autorizada por el mismo confirmador | Rechazo. |
| IAM-T09 | Reutilizar autorización para otra venta/pieza | Rechazo. |
| IAM-T10 | Desactivar usuario con eventos históricos | Eventos conservan actor original. |
| IAM-T11 | Operación offline con usuario válido | Permitida según permisos locales. |
| IAM-T12 | Manipular interfaz para mostrar acción no autorizada | La validación de dominio/transacción rechaza la mutación. |
| IAM-T13 | Credencial incorrecta repetida | Protección de intentos según política aprobada. |
| IAM-T14 | Restaurar backup en otra instalación | Se aplica la política de identidad/instalación definida; no asumir autenticación válida automáticamente. |
| IAM-T15 | Primer inicio en instalación nueva | Se presenta el asistente y se crea una sola cuenta OWNER antes de habilitar operaciones de negocio. |
| IAM-T16 | Intentar repetir bootstrap después de completarlo | Rechazo; no se crea otro primer OWNER mediante el asistente. |
| IAM-T17 | Intentar auto-registro de OWNER después del bootstrap | Rechazo. |
| IAM-T18 | OWNER autorizado crea una cuenta posterior | Permitido con actor, permisos, asignaciones y auditoría trazables. |
| IAM-T19 | ADMIN intenta crear o administrar cuentas posteriores | Rechazo. |
| IAM-T20 | Base local ausente/corrupta tras bootstrap | Si sobreviven marcadores de instalación previa, entrar en recuperación controlada/fail-closed; el borrado total del origen queda sujeto a RCS-N14. |
| IAM-T21 | Dos pestañas ejecutan bootstrap simultáneamente | Solo una crea el primer OWNER; la otra rechaza al observar bootstrap COMPLETED. |
| IAM-T22 | Falta verificador para cuenta ACTIVE | Rechazo de autenticación; no generar credencial por defecto. |
| IAM-T23 | Se revoca un rol mientras otra pestaña mantiene sesión | `authGeneration` invalida la sesión antigua antes de una nueva mutación. |
| IAM-T24 | Intentar desactivar o quitar OWNER al último propietario activo | Rechazo. |
| IAM-T25 | Se elimina todo el almacenamiento local del origen | El sistema no puede distinguir por sí solo este caso de una instalación nueva; limitación aceptada y documentada, sin afirmar protección absoluta. |
| IAM-T26 | Registrar `loginId` con espacios iniciales/finales o variación de mayúsculas respecto de uno existente | Se detecta colisión tras aplicar la normalización aprobada y se rechaza el duplicado. |
| IAM-T27 | Intentar cambiar libremente el `loginId` desde el perfil ordinario | Rechazo; el cambio solo se permite mediante procedimiento autorizado y auditado. |

Las pruebas no se han ejecutado. Son criterios propuestos.

## 12. Criterio de aprobación técnica

IAM-PWA-V2-001 podrá proponerse para aprobación técnica cuando:

- se cierre la matriz de permisos atómicos;
- se valide y cierre la propuesta de persistencia RCS-N13;
- se mantenga documentada y aplicada la limitación RCS-N14 aceptada funcionalmente, sin presentar la protección local como inviolable;
- se resuelva el alta y recuperación del Propietario;
- se seleccione y pruebe el esquema de credenciales;
- se definan sesiones, bloqueo y ciclo de vida de usuarios;
- se alinee el modelo persistente con el RCS;
- COM, INV y RET referencien la identidad de actor de forma coherente;
- se definan límites de seguridad y backup/restauración;
- se ejecuten pruebas de autorización y separación de responsabilidades en un prototipo aislado.

**Estado actual: propuesta normativa basada en decisiones funcionales aprobadas. No apta todavía para congelación ni implementación.**

## 13. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Contrato inicial; incorpora autenticación individual local/offline, perfiles funcionales, separación de responsabilidades y límites de seguridad aprobados para el MVP. | Propuesta inicial |
| 0.2 | 2026-12-21 | Descompone la matriz preliminar en permisos atómicos, asignación por rol, restricciones contextuales y recomendación de roles múltiples por usuario. | Pendiente de revisión y aprobación de matriz |
| 0.3 | 2026-12-21 | Registra aprobación funcional de múltiples roles simultáneos por usuario, unión explícita de permisos y restricciones de separación por identidad individual. | Decisión funcional aprobada; diseño técnico pendiente |
| 0.4 | 2026-12-21 | Registra aprobación del bootstrap guiado del primer OWNER, cierre del registro público posterior, administración de cuentas por OWNER autorizado y controles fail-closed ante pérdida de la base. | Histórico |
| 0.5 | 2026-12-21 | Incorpora propuesta de persistencia separada para usuarios, verificadores y asignaciones de roles; referencia `authGeneration`, transacción atómica de bootstrap y límite técnico ante borrado total del almacenamiento local (RCS-N14). No aprueba perfil criptográfico ni implementación. | Histórico |
| 0.6 | 2026-12-21 | Alinea la propuesta IAM con los campos de atribución `actorUserId` y `createdByUserId` propuestos en RCS 1.1; mantiene RCS-N06 abierto para auditoría cruzada. | Histórico |
| 0.7 | 2026-12-21 | Registra la aprobación funcional del `loginId` único, independiente del nombre visible, con comparación sin distinguir mayúsculas/minúsculas y recorte de espacios periféricos; el cambio requiere procedimiento autorizado. Registra la aceptación expresa del límite offline RCS-N14 y actualiza criterios y pruebas. No aprueba perfil criptográfico, recuperación, implementación ni congelación. | Decisiones funcionales aprobadas; diseño técnico y auditoría pendientes |
