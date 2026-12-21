# Informe de propagación documental — Registro Canónico PWA V2 v0.3

**Identificador:** PROP-RCS-PWA-V2-001  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Rama:** `feature/pwa-v2-motor-matematico`  
**Estado:** propagación documental realizada; auditoría cruzada posterior requerida.

## 1. Objetivo

Propagar a los documentos subordinados las dos decisiones adoptadas en el Registro Canónico v0.3:

1. `legacyState` conserva el keyPath físico `key` exigido por A1; cada registro debe cumplir `key === snapshotId`, donde `snapshotId` es el identificador lógico estable.
2. `meta` es el store de control compartido del MVP PWA V2. Todas las transacciones mutantes de aplicación lo incluyen en modo `readwrite`; `dataGeneration` es global y se incrementa atómicamente en las mutaciones que alteran datos cubiertos por snapshot.

## 2. Documentos actualizados y verificados

| Documento | SHA verificado |
|---|---|
| `REGISTRO_CANONICO_STORES_PWA_V2.md` v0.3 | `a71911d3d8c0e63036fd2bdc93f4ed3f92434d31` |
| `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | `041839bd1bc7f0920549f958eea6ef06f47b33be` |
| `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md` | `60ab7306df6a05baf3a299711b19983635c1303b` |
| `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | `99572ee0226e01f13ca3df1c4d4e69a807ee09f9` |
| `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md` | `bb898428c153ed59d98fbacdab15678a37be6d97` |
| `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md` | `2d7369ffee93e79dfcb4e6231fd5600c5cc178df` |
| `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` | `6a0af50488ddf67eef10540177d1efee88256595` |

## 3. Cambios propagados

### 3.1 Gestor IndexedDB
- Añade al catálogo físico `commandReceipts` y los cuatro stores de evidencia de migración.
- Define `legacyState.key` como keyPath y `snapshotId` como campo/índice lógico igual a key.
- Incorpora el contrato de `meta` compartido y `dataGeneration`.

### 3.2 Gestor de transacciones/idempotencia
- Todas las transacciones mutantes incluyen `meta` readwrite además de recibos y stores de dominio.
- La comprobación de mantenimiento y el incremento de generación se realizan dentro de la misma transacción.
- Los checkpoints de migración se asignan a `migrationBatches`, sin duplicarlos en `meta` o `commandReceipts`.

### 3.3 Gestor de concurrencia
- Sustituye la decisión abierta de store de control por `meta`.
- Define solapamiento transaccional entre comandos mutantes y adquisición/renovación/finalización de mantenimiento.
- Fija `dataGeneration` global para el MVP; conserva la medición de contención como requisito de prototipo.

### 3.4 Gestor de backups/restauración
- El perfil V2 incluye `commandReceipts` y los stores de evidencia de migración.
- Define inclusión de `meta`, `dataGeneration` y snapshots legacy.
- Especifica el par `key === snapshotId` para `legacyState`.

### 3.5 Motor de migración
- Reconoce los cuatro stores de evidencia como parte del catálogo canónico.
- Retira `migrationStaging` y `*_staging` de la base activa; staging requiere base temporal/paralela aislada o mecanismo externo, aún sujeto a prototipo.
- Alinea el snapshot legado con A1.

### 3.6 Modelo de datos
- Incluye los stores técnicos y de evidencia de migración.
- Remite al Registro v0.3 para claves y clasificación.
- Incorpora las reglas de `meta` y `legacyState`.

## 4. Verificaciones realizadas

Se recuperaron de nuevo los siete documentos desde la rama después de cada actualización. Se comprobó que no permanecieran referencias explícitas a:
- decisión abierta entre `meta` y `coordination`;
- `meta` como opción provisional;
- `snapshotId` como keyPath físico;
- inclusión condicional de `commandReceipts`;
- elección pendiente entre generación global y por dominio.

La búsqueda no detectó esas contradicciones residuales en los documentos actualizados.

## 5. Pendientes técnicos que no quedan resueltos por edición documental

1. **Prototipo IndexedDB:** demostrar que comandos y mantenimiento se serializan al compartir `meta` en sus transacciones readwrite.
2. **Contención:** medir el coste del contador global `dataGeneration` bajo escrituras concurrentes.
3. **Restauración/fencing:** definir cómo establecer una `recoveryEpoch` monotónica que no pueda retroceder al restaurar un snapshot antiguo.
4. **Versión exacta del esquema:** fijar versión estructural y stores obligatorios/condicionales por versión.
5. **Staging:** seleccionar y probar base temporal/paralela y activación segura.
6. **Pruebas de backup:** demostrar snapshot consistente que incluya todos los stores exigidos por el Registro.

Además, la excepción de ventas de prueba debe propagarse a arquitectura funcional y modelo de migración si aún no está reflejada en todos los documentos normativos. Este trabajo no la declara resuelta.

## 6. Límites y dictamen

- Trabajo exclusivamente documental en la rama `feature/pwa-v2-motor-matematico`.
- No se modificó código, `main`, datos locales, Android ni motor matemático.
- No se ejecutaron prototipos ni pruebas de navegador.
- No se ejecutó migración ni restauración.
- No se aprueba implementación.

**Dictamen:** las decisiones sobre `legacyState` y `meta` fueron propagadas a los seis documentos dependientes indicados y al modelo de datos. La consistencia documental debe confirmarse mediante una auditoría cruzada nueva; la aprobación técnica sigue bloqueada por pruebas de prototipo y decisiones pendientes de recuperación, staging y versionado.
