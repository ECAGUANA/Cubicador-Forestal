# Seguimiento de auditoría — AUD-A2-01 y AUD-A2-02

**Identificador:** AUD-FU-A2-01-02  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Rama:** `feature/pwa-v2-motor-matematico`  
**Alcance:** cierre documental de jerarquía normativa y diseño de activación aislada.  
**Dictamen:** AUD-A2-01 RESUELTO DOCUMENTALMENTE; AUD-A2-02 ALINEADO A NIVEL DE DISEÑO, PERO ABIERTO HASTA PROTOTIPO Y PRUEBAS.

## 1. Documentos y huellas verificadas

| Documento | SHA |
|---|---|
| `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` (A3) | `41efbb1b19c0f341038a285379626f5a45634e3e` |
| `REGISTRO_CANONICO_STORES_PWA_V2.md` | `66ad6f6278beca8d92c63f041104b08f768d22a2` |
| `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md` | `d5f0b7bd4b7c73759dea940e2a2cc83eca77f347` |
| `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | `69436284c0b2ed7c2eb1a8436c28540789b135ab` |
| `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | `47eef2d855eb19ed1be44f501e3ad6580b762d27` |

## 2. AUD-A2-01 — Autoridad documental

**Resultado: RESUELTO DOCUMENTALMENTE.**

A3 introduce una jerarquía sin circularidad:
1. decisiones expresas del usuario;
2. Especificación Técnica y enmiendas, como autoridad de requisitos;
3. Registro Canónico, como fuente única del catálogo físico (stores, claves, keyPaths, índices y clasificación);
4. diseños técnicos subordinados;
5. pruebas y auditorías como evidencia.

Se aclara que el Registro v0.3 es canónico para el diseño documental, pero su autoridad no equivale a aprobación para implementar el esquema. El encabezado y estado de no aprobación se conservan.

El Registro fue actualizado para reflejar exactamente esa jerarquía. A3 reemplaza expresamente A2 B.1.

## 3. AUD-A2-02 — Staging y activación

**Resultado: ALINEADO DOCUMENTALMENTE; NO CERRADO TÉCNICAMENTE.**

A3 reemplaza A2 B.2 y fija un protocolo candidato fail-closed:
- base IndexedDB paralela aislada para destino;
- registro de control separado `CubicadorForestalControl`;
- estados persistentes PREPARED, QUIESCING, SOURCE_FENCED, SELECTOR_SWITCHED, VERIFYING_TARGET y COMMITTED;
- fuente cercada como `RETIRED_READ_ONLY`;
- selector durable no confundido con una transacción distribuida;
- validación del destino y acuse de arranque antes de COMMITTED;
- recuperación en solo lectura si hay interrupción después de cercar la fuente;
- ninguna activación automática por timeout o por el mero hecho de que una base abra.

El motor de migración, gestor IndexedDB y gestor multi-pestaña recibieron la propagación correspondiente. El motor separa ahora el commit de conversión en destino del commit de activación de la base operativa.

### 3.1 Riesgo adicional detectado y tratado como prerrequisito

La PWA V1 auditada no puede presumirse compatible con el registro de control A3 ni con el estado `RETIRED_READ_ONLY`. Por tanto, antes de migrar se requiere una versión puente de PWA/Service Worker que:
- consulte el registro de control;
- respete el selector y el fencing;
- incorpore el registro `meta` de fencing en la fuente cuando no exista, mediante upgrade estructural no destructivo;
- preserve íntegramente `state/main`;
- impida que shells antiguos, offline o suspendidos sigan escribiendo sin el gate.

Si no se demuestra que todos los clientes capaces de escribir están cercados, no se puede declarar SOURCE_FENCED y la migración queda bloqueada. Esta es una condición de seguridad, no un detalle opcional de despliegue.

### 3.2 Pruebas todavía obligatorias

No se ejecutaron prototipos. Siguen pendientes pruebas reales en navegadores objetivo:
- pestañas concurrentes y suspendidas;
- Service Worker antiguo/offline y versión puente;
- cierre/crash en cada transición;
- registro de control inaccesible/corrupto;
- selector cambiado con destino no disponible;
- destino con build/esquema incompatible;
- recuperación después de SOURCE_FENCED;
- evidencia de cero escrituras en la fuente retirada y cero exposición de staging.

Por ello, AUD-A2-02 no se declara cerrado para aprobación técnica ni para implementación.

## 4. Límites

- Revisión documental estática de los cinco archivos listados.
- No se modificó código, `index.html`, `sw.js`, motor matemático ni datos locales.
- No se abrió ni alteró IndexedDB/localStorage.
- No se ejecutó migración, backup ni restauración.
- No se modificó `main` ni el proyecto Android.
- No se aprobó implementación.

## 5. Dictamen y siguientes pasos

- **AUD-A2-01:** cerrado documentalmente.
- **AUD-A2-02:** contrato documental propagado; abierto hasta prototipo y pruebas.
- **Implementación/migración productiva:** NO AUTORIZADAS.

Siguiente secuencia:
1. Auditoría independiente de A3 y propagación.
2. Completar contrato del registro de control y matriz de estados/transiciones/recuperación.
3. Diseñar plan de prototipo aislado sin tocar datos productivos.
4. Solo después de revisión y autorización expresa, implementar el prototipo en rama de desarrollo y ejecutar pruebas de fallo/concurrencia.

