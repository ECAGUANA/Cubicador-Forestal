# Auditoría independiente de A3 y propagación — PWA V2

**Identificador:** AUD-A3-01  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Rama revisada:** `feature/pwa-v2-motor-matematico`  
**Alcance:** coherencia de A3, Registro Canónico y propagación a gestores de migración, IndexedDB, concurrencia, transacciones y respaldos.  
**Método:** lectura estática de los documentos vigentes en la rama y contraste de términos, estados, responsabilidades y contratos. No se ejecutó código ni prototipo.

## 1. Fuentes y huellas revisadas

| Documento | SHA revisado |
|---|---|
| `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` | `41efbb1b19c0f341038a285379626f5a45634e3e` |
| `REGISTRO_CANONICO_STORES_PWA_V2.md` | `66ad6f6278beca8d92c63f041104b08f768d22a2` |
| `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md` | `d5f0b7bd4b7c73759dea940e2a2cc83eca77f347` |
| `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | `69436284c0b2ed7c2eb1a8436c28540789b135ab` |
| `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | `47eef2d855eb19ed1be44f501e3ad6580b762d27` |
| `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md` | `bb898428c153ed59d98fbacdab15678a37be6d97` |
| `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md` | `60ab7306df6a05baf3a299711b19983635c1303b` |
| `ARQUITECTURA_FUNCIONAL_PWA_V2.md` | `b0cc8d7419c7eb79651cf636ce3b4c86f8f1ac9c` |
| `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` | `0ec15ae739eba1e5978b765e5edd798248e1eb8b` |
| `SEGUNDA_AUDITORIA_CRUZADA_POST_ENMIENDA_A2_PWA_V2.md` | `4f207b96178766e2bd988888effc1e6a951e980f` |

## 2. Resumen ejecutivo

A3 resuelve la contradicción de jerarquía documental y mejora sustancialmente el contrato de activación: separa conversión de activación, introduce selector de control, define estados persistentes y adopta recuperación fail-closed.

Sin embargo, la propagación aún no es integral. Se identifican **2 hallazgos críticos, 3 altos y 1 medio**. El principal riesgo es que el registro de control se trata como autoridad del selector, pero todavía no tiene contrato de respaldo/restauración, y los diseños subordinados conservan frases heredadas que describen activación atómica incompatible con A3.

**Dictamen: NO APTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN.** A3 puede permanecer como enmienda documental vigente para revisión, pero el protocolo no debe implementarse ni usarse para migración productiva hasta resolver los hallazgos y probar el prototipo.

## 3. Controles que pasan

1. **Jerarquía normativa:** A3 C.1 distingue correctamente autoridad de requisitos y autoridad del catálogo físico. El Registro Canónico se actualizó para reflejar esa distinción y conserva el estado no aprobado para implementación.
2. **Separación conversión/activación:** el Motor de Migración ahora distingue `migrationStatus=COMMITTED` como cierre de conversión en destino y `activationStatus=COMMITTED` como activación verificada.
3. **Selector separado:** el Gestor IndexedDB reconoce `CubicadorForestalControl` y deja de asumir que el destino operativo tendrá siempre el nombre `CubicadorForestalDB` en el arranque descrito por A3.
4. **Gate de shell legado:** Especificación y Motor reconocen que la versión V1 no debe presumirse compatible y exigen una versión puente y preservación de `state/main`.
5. **Recuperación fail-closed:** A3 establece solo lectura cuando la activación queda en estado ambiguo después de cercar la fuente.
6. **Sin cambios no autorizados:** esta auditoría no modificó código, motor matemático, `index.html`, `sw.js`, datos locales, `main` ni Android.

## 4. Hallazgos

### AUD-A3-01 — CRÍTICO: la base de control no tiene contrato de backup/restauración

**Evidencia:** A3 C.2.2 sitúa el selector y los estados de activación en la base separada `CubicadorForestalControl`. El Gestor de Respaldos enumera stores de la base de dominio en V2_FULL, pero no define backup de la base de control, su manifiesto, checksum, restauración ni reglas para reconciliar el selector con la base de dominio restaurada.

**Riesgo:** restaurar solo la base de dominio puede dejar un selector apuntando a una base inexistente, antigua o distinta. Restaurar control y dominio de momentos diferentes puede habilitar un destino no validado o bloquear una instalación legítima. La pérdida/corrupción de la base de control deja el arranque en modo de recuperación, pero todavía no hay procedimiento de recuperación del propio selector.

**Requisito de cierre:** definir un paquete de recuperación coordinado que incluya base de control y dominio, identidad de instalación, activationId, nombres/huellas de ambas bases, schemaVersion, dataGeneration, fencingToken y manifiestos. Definir cómo restaurar control y dominio sin habilitar escrituras hasta validar su correspondencia. La restauración no debe poder reconstruir COMMITTED por inferencia.

### AUD-A3-02 — CRÍTICO: fencing legado no está demostrado para clientes V1 ya instalados

**Evidencia:** A3 C.2.5 exige que todas las transacciones mutantes consulten `meta` y rechacen `RETIRED_READ_ONLY`. A3 C.2.7 y el Motor añaden como prerequisito una versión puente. Sin embargo, el Gestor IndexedDB describe el esquema legado conocido como versión 1 con store `state` y clave `main`; no especifica una migración estructural de puente, versión objetivo de puente, estrategia para `onblocked`, ni cómo se demuestra que no quedan clientes antiguos que puedan abrir/escribir sin validar el registro de control.

**Riesgo:** una pestaña V1 que no consulta el control ni valida `meta` podría seguir escribiendo en la fuente si permanece conectada o vuelve a abrirla. La barrera transaccional de A3 solo protege a clientes que ejecutan el nuevo contrato. La actualización de IndexedDB puede bloquearse por conexiones abiertas, y el protocolo no puede declarar SOURCE_FENCED mientras el cliente antiguo siga teniendo capacidad de escritura.

**Requisito de cierre:** diseñar y probar un plan de versión puente: upgrade no destructivo de V1 que preserve byte/lógicamente `state/main`, incorporación de fencing, manejo de `versionchange/blocked`, política de Service Worker y caché, expiración/cierre de clientes antiguos, y evidencia de que un shell anterior no puede volver a escribir tras el upgrade. Definir explícitamente qué sucede si el usuario mantiene el dispositivo offline y nunca recibe la versión puente. Hasta resolverlo, SOURCE_FENCED no es un estado demostrable.

### AUD-A3-03 — ALTO: Gestor de Respaldos conserva duplicación de meta y omite base de control

**Evidencia:** en sección 3.2 de Backup V2, `meta` aparece dos veces en la lista. El documento también dice que la lista exacta se deriva del Registro Canónico v0.3, pero no incorpora el registro de control A3.

**Riesgo:** ambigüedad en el manifiesto de backup, conteos y validación; además, el backup puede aparentar ser completo aunque no contenga el selector necesario para arrancar.

**Requisito de cierre:** eliminar duplicación; separar explícitamente perfiles de backup de dominio y de control o definir paquete coordinado; versionar la matriz de stores obligatorios/condicionales por schemaVersion y definir consistencia temporal entre control y dominio.

### AUD-A3-04 — ALTO: RCS mantiene transacción de activación obsoleta e incompatible

**Evidencia:** la matriz de transacciones del Registro Canónico aún define “Activar V2” como `meta` + stores destino, con transición `activeDataModel=V2` y `migrationStatus=COMMITTED` atómica con selector/activación. A3 C.2 establece que el selector vive en una base de control separada y que no existe atomicidad IndexedDB entre bases. Además, la matriz no diferencia cierre de conversión en destino y activación de la base operativa.

**Riesgo:** el catálogo canónico conserva una instrucción incompatible con la especificación normativa A3. Los diseños podrían implementar una transacción que no puede abarcar los stores de dominio y la base de control.

**Requisito de cierre:** sustituir la fila por dos operaciones diferenciadas: (a) cerrar/validar conversión en destino, dentro de la base destino; (b) activar base operativa mediante la máquina de estados de A3 y el registro de control externo. Identificar stores/transacciones por base y prohibir describir la activación como atómica entre bases.

### AUD-A3-05 — ALTO: el gestor de transacciones conserva contrato de activación final separada, no propagado a A3

**Evidencia:** sección 10 del Gestor de Transacciones indica que “la activación global V2 sigue siendo una transacción final separada, solo después de todas las conciliaciones”. Aunque el documento distingue checkpoints de lotes en `migrationBatches`, no especifica que la activación es una secuencia multi-base gobernada por control A3 y no una transacción final de dominio.

**Riesgo:** el componente de transacciones puede inducir a implementar una activación local que no actualiza de forma coordinada el selector, el fencing de la fuente ni el acuse de arranque.

**Requisito de cierre:** reemplazar la afirmación por referencia normativa explícita a A3 C.2; aclarar que el gestor de transacciones ejecuta comandos dentro de una base y no ofrece atomicidad distribuida. La activación es responsabilidad del coordinador/migrador y su máquina de estados.

### AUD-A3-06 — MEDIO: el gestor IndexedDB conserva nombre fijo en responsabilidades y ciclo de apertura

**Evidencia:** aunque la nueva sección 3.1 resuelve la base activa por selector, las responsabilidades y el ciclo de apertura siguen describiendo abrir `CubicadorForestalDB` directamente. La sección 4 lo identifica como nombre legado conocido, pero las secciones 3.1 y 7 no separan con suficiente claridad bootstrap legado de resolución normal por control.

**Riesgo:** dos rutas de apertura podrían competir: una que abre directamente la base antigua y otra que resuelve la base por selector. Un arranque podría ignorar el selector si el consumidor usa la API fija anterior.

**Requisito de cierre:** declarar `CubicadorForestalDB` únicamente como nombre legado conocido para bootstrap de instalaciones sin control; toda apertura operativa posterior debe pasar por el resolver del registro de control. Añadir pruebas que detecten cualquier apertura directa fuera del bootstrap.

## 5. Propagación por documento

| Documento | Resultado |
|---|---|
| Especificación A3 | Contrato principal definido; falta concretar recuperación del control y prueba de versión puente |
| Registro Canónico | Jerarquía alineada; fila de activación aún obsoleta |
| Motor de Migración | Separó conversión y activación; requiere concretar gate V1 y protocolo completo de control |
| Gestor IndexedDB | Resolver de control agregado; persiste ambigüedad de bootstrap/nombre fijo |
| Gestor de concurrencia | Barrera A3 propagada; falta incorporar explícitamente versión puente y condición de no clientes antiguos |
| Gestor de respaldos | No propagado a control A3; duplicación de meta permanece |
| Gestor de transacciones | Mantiene redacción de activación final separada, insuficiente para A3 |
| Arquitectura funcional y Modelo de Datos | No requieren cambios funcionales por A3; su alcance sigue separado de implementación |

## 6. Límites de esta auditoría

- Auditoría estática documental; no se ejecutó navegador ni prototipo.
- No se inspeccionó una instalación real ni clientes offline.
- No se probó actualización de Service Worker, cierre de conexiones ni fencing.
- No se verificó backup real ni restauración.
- No se modificó ningún documento fuente durante esta auditoría.

## 7. Dictamen y prioridad

**NO APTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN.**

Orden recomendado:
1. AUD-A3-01 y AUD-A3-02: control durable/restaurable y fencing efectivo de V1.
2. AUD-A3-04 y AUD-A3-05: eliminar contratos de activación incompatibles.
3. AUD-A3-03 y AUD-A3-06: cerrar backup y resolver apertura/selector.
4. Repropagar y ejecutar una nueva auditoría cruzada.
5. Diseñar prototipo aislado solo después de revisión documental; ninguna migración productiva queda autorizada.

