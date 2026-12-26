# Sync conflict spike

Objetivo: sincronizar un KDBX entre dispositivos sin pérdida silenciosa de datos, con merge por entrada y copias de conflicto explícitas.

## Política base

Nunca last-writer-wins silencioso. Antes de cualquier merge:

1. Guardar una copia local cifrada del archivo actual.
2. Descargar la versión remota a un temporal.
3. Si el remoto es idéntico al último sync, no hacer nada.
4. Si solo cambió un lado, fast-forward.
5. Si cambiaron ambos, hacer merge de tres vías usando la última copia sincronizada como base.

Para el merge de tres vías hace falta una base. Guardar la última copia sincronizada cifrada en el directorio de datos de la app (misma contraseña/keyfile, nunca en claro) o, como mínimo, un snapshot por entrada con hashes y valores. Sin base no se puede distinguir "campo sin cambios" de "campo cambiado al mismo valor".

## Identidad y merge

- Entradas: UUID de KDBX. Nunca emparejar por título.
- Grupos: UUID. Mover/renombrar se resuelve por UUID; si dos lados mueven el mismo grupo a padres distintos, conservar la jerarquía local y crear un grupo/entrada de conflicto para la remota.
- Campos: merge por nombre de campo.
  - Solo un lado cambió: aceptar.
  - Ambos cambiaron al mismo valor: aceptar.
  - Ambos cambiaron a valores distintos: conservar el valor local en la entrada principal y crear una copia de conflicto con el valor remoto.
- `Value` protegido/no protegido: preservar el flag del lado que ganó el campo; si hay conflicto, la copia conserva el flag remoto.
- Tags: unión, sin duplicados; si hay conflicto de semántica, unión es segura.
- Custom data de entrada: merge por clave; conflicto de valor -> copia de conflicto.
- Attachments: comparar por nombre + SHA-256 del contenido. Mismo nombre y distinto contenido -> renombrar la copia remota con sufijo de conflicto.
- Historial: antes de sobrescribir una entrada, añadir la versión perdedora al historial KDBX. La copia de conflicto debe incluir su propio historial.
- Iconos custom: merge por UUID/hash; si colisiona, conservar ambos.
- Metadatos: nombre/descripción de base, recycle bin, `deleted_objects`; conflictos de metadatos se registran y se conserva el local, salvo campos aditivos.
- Borrado:
  - Borrado en un lado y sin cambios en el otro: borrar.
  - Borrado en un lado y modificado en el otro: conservar la versión modificada y marcarla como conflicto (no perder la edición).
- Entradas nuevas con el mismo UUID en ambos lados: tratar como modificación conflictiva.

## Copias de conflicto

- Archivo: `vault (conflict YYYY-MM-DD HH-MM-SS).kdbx` junto al vault o en una carpeta de conflictos.
- Entrada: copia con UUID nuevo, título `Título (conflicto YYYY-MM-DD HH-MM-SS)` y tag `conflict`.
- Nunca sobrescribir el archivo remoto ni el local original durante el merge.
- Mostrar un resumen de conflictos en la UI y permitir resolverlos manualmente.

## Transportes

Adaptador común:

```text
stat() -> version/etag/mtime
download() -> bytes
upload(bytes, expected_version) -> new_version | conflict
```

- Carpeta local: copia atómica a temporal + rename; lockfile para evitar dos instancias.
- WebDAV/Nextcloud: `ETag` + `If-Match` en `PUT`; si falla, re-descargar y re-merge.
- S3-compatible: `ETag`/versión + conditional put si el proveedor lo soporta.
- Google Drive/Dropbox/OneDrive: `revision`/`etag`/`contentHash` y upload condicional o detección de cambio tras subir.
- Subida optimista: si el remoto cambió entre descarga y subida, no forzar; re-descargar, re-merge y reintentar con límite.

El vault viaja cifrado; el proveedor no debe ver secretos. Los tokens OAuth van al keychain del sistema. El sidecar de passkey-unlock, si existe, debe sincronizarse junto con el KDBX.

## Pruebas necesarias

- Dos clientes, ediciones en campos distintos -> merge limpio.
- Dos clientes, mismo campo distinto valor -> dos versiones conservadas.
- Edición concurrente de tags, custom data y attachments.
- Borrado vs modificación.
- Mover/renombrar grupos en ambos lados.
- Offline prolongado y reconexión.
- Fallo de subida condicional y reintento.
- Pérdida de la base local -> comportamiento seguro (no merge ciego).
- Round-trip con KeePassXC después del merge.

## Tareas de spike

1. Implementar un modelo en memoria de `VaultSnapshot` + merge de tres vías con tests.
2. Añadir adaptador de carpeta local con lockfile y copia atómica.
3. Añadir adaptador WebDAV con `ETag`/`If-Match`.
4. Probar merge real sobre un KDBX generado por `keepass` y abrirlo con KeePassXC.
