# Contrato de identidad, autenticación y autorización — Cubicador Forestal PWA V2

**Identificador:** IAM-PWA-V2-001  
**Versión:** 0.1  
**Estado:** PROPUESTA NORMATIVA — decisiones funcionales aprobadas; diseño técnico y RCS pendientes  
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
10. El contrato no autoriza por sí solo incorporar un store users ni modificar el RCS.

## 3. Principios de identidad

- **Identidad individual:** cada cuenta corresponde a una persona y tiene un identificador estable e inmutable.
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

Los nombres canónicos anteriores son propuestas de identificadores de rol. La matriz atómica de permisos y la posibilidad de asignar más de un rol a una persona deben cerrarse antes de aprobación técnica.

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

## 6. Matriz funcional preliminar de permisos

Esta matriz expresa el alcance funcional inicial; no es todavía una matriz técnica exhaustiva.

| Capacidad | OWNER | ADMIN | COMMERCIAL | INVENTORY | AUDITOR |
|---|---:|---:|---:|---:|---:|
| Consultar operaciones y reportes | Sí | Sí | Sí | Sí | Sí |
| Administrar configuración general | Sí | Según alcance | No | No | No |
| Administrar usuarios y asignaciones ordinarias | Sí | Según límites | No | No | No |
| Crear/editar órdenes | Sí | Sí | Sí | No | No |
| Confirmar ventas | Sí | Según autorización explícita | Sí | No | No |
| Ejecutar recepción/inspección de restituciones | Sí, si está autorizado y no es el confirmador | Según permiso y separación | No por defecto | Sí | No |
| Aprobar excepción de separación | Sí, si es identidad independiente | Solo con permiso expreso e independencia | No por defecto | No por defecto | No |
| Registrar operaciones ordinarias de inventario | Sí | Sí | No | Sí | No |
| Modificar o borrar auditoría | No | No | No | No | No |

**Advertencia:** los permisos de OWNER y ADMIN no anulan las restricciones de separación de responsabilidades. Un rol elevado no permite autoaprobar una restitución ni borrar la trazabilidad. La matriz debe descomponerse en permisos atómicos y validaciones contextuales antes de implementación.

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

No se fija aquí un algoritmo, parámetros criptográficos ni mecanismo de recuperación definitivo. Deben seleccionarse y probarse en el diseño técnico, utilizando capacidades criptográficas mantenidas por la plataforma cuando corresponda.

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
3. Alta inicial del primer Propietario y recuperación de acceso si se pierde su credencial.
4. Modelo de credenciales, derivación, parámetros y almacenamiento.
5. Política de bloqueo, intentos, sesión e inactividad.
6. Cambio, desactivación y recuperación de usuarios.
7. Semántica de autenticación al restaurar un backup en otra instalación.
8. Atribución de operaciones cuando una sesión expira durante un comando.
9. Modelo de autorización de excepciones y prevención de reutilización.
10. Stores, campos, claves e índices necesarios, sujetos a enmienda del RCS.
11. Pruebas de manipulación local, permisos, concurrencia y separación de responsabilidades.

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

Las pruebas no se han ejecutado. Son criterios propuestos.

## 12. Criterio de aprobación técnica

IAM-PWA-V2-001 podrá proponerse para aprobación técnica cuando:

- se cierre la matriz de permisos atómicos;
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
| 0.1 | 2026-12-21 | Contrato inicial; incorpora autenticación individual local/offline, perfiles funcionales, separación de responsabilidades y límites de seguridad aprobados para el MVP. | Pendiente de diseño técnico y auditoría |
