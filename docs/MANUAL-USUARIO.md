# Manual de usuario de Vaultix

**Versión:** 0.1.0 (Fase 1) · **Formato de archivo:** KDBX 4.1 · **Licencia:** GPL-3.0

Vaultix es un gestor de secretos *local-first*: tus credenciales viven en un archivo
`.kdbx` cifrado en tu equipo, compatible con KeePassXC y KeePassDX. Cada tipo de
credencial (login, tarjeta, passkey, clave SSH, Wi-Fi, nota segura…) se muestra con la
presentación que le corresponde, en lugar de una ficha genérica.

Este manual cubre la instalación, el uso diario y la solución de problemas. La
arquitectura interna y los diagramas de los flujos están en
[ARQUITECTURA.md](ARQUITECTURA.md); el estado del proyecto, en
[PLAN-FASE-1.md](PLAN-FASE-1.md). English version: [MANUAL-USUARIO-EN.md](MANUAL-USUARIO-EN.md).

---

## 1. Instalación

### Linux (AppImage)

1. Descarga `Vaultix_0.1.0_amd64.AppImage`.
2. Dale permisos de ejecución (`chmod +x`) y ejecútalo, o haz doble clic si tu entorno
   lo permite.

Requisitos del sistema:

- Ubuntu 24.04 o posterior (el binario se compila contra glibc 2.39).
- `libwebkit2gtk-4.1-0` (el WebView del sistema; no se embarca en el AppImage).
- `libfuse2t64` (en Ubuntu 22.04 el paquete equivalente es `libfuse2`). Si no puedes
  instalar FUSE, ejecuta:
  `./Vaultix_0.1.0_amd64.AppImage --appimage-extract-and-run`

> `deb`/`rpm`/`pacman` no se publican a propósito: el AppImage es el formato que
> reutiliza el actualizador de la aplicación.

### Windows

Ejecuta el instalador MSI o NSIS. Ambos son compatibles con las actualizaciones
automáticas.

### macOS

Abre el DMG y arrastra la app a Aplicaciones, o ejecuta el `.app` directamente.

### Desde el código fuente

Requisitos: Node.js 22+, npm 10+, Rust estable y las dependencias de Tauri 2 de tu
plataforma (en Linux: `webkit2gtk-4.1`, `libgtk-3`, `libxdo`).

```bash
npm install
npm run tauri dev        # desarrollo
npm run tauri build      # empaquetado
```

---

## 2. Primer arranque: crear o abrir una bóveda

Al iniciar, Vaultix muestra la **pantalla de bloqueo**:

![Pantalla de bloqueo de Vaultix](img/lock-screen.png)

- **Archivos recientes:** los últimos 8 archivos abiertos, con su nombre y fecha.
- **Examinar…:** diálogo nativo para elegir cualquier archivo `.kdbx`.
- **Crear archivo nuevo:** asistente para crear una bóveda nueva con contraseña
  maestra (y keyfile opcional).
- **Biblioteca de archivos** (ícono de lupa): lista las bases KDBX recientes; cada
  fila tiene una acción para **mover el archivo a la papelera** del sistema
  (nunca se borra de forma permanente) y la lista se refresca después. No se puede
  mover a la papelera la bóveda que está abierta.

Para desbloquear necesitas:

1. **Contraseña maestra** del archivo.
2. **Keyfile (opcional):** archivo binario o hexadecimal. El selector de formato incluye
   «Auto-detectar» (default): Vaultix intenta decodificar el contenido como hexadecimal y,
   si no lo es, lo usa como bytes crudos. El formato que funcione queda recordado por bóveda.
   KeePassXC avisa «old key file format» con keyfiles hexadecimales: para interoperar sin
   avisos, usa keyfiles binarios.

Si te equivocas, Vaultix indica que la contraseña o el keyfile no son correctos; la
bóveda nunca se abre a medias.

> **Passkey del teléfono y llaves de hardware:** métodos reales (WebAuthn con extensión
> PRF); se registran en Ajustes → Seguridad y desbloquean la bóveda sin contraseña
> maestra (ver «Passkeys de la bóveda» en la sección Seguridad). La pestaña **YubiKey**
> reutiliza la misma ceremonia: conectá una YubiKey 5 (firmware 5.4 o superior) u otra
> llave con PRF y el navegador la ofrecerá en el picker.

### Recordar la contraseña en el keychain del sistema

La pantalla de bloqueo (y el asistente de creación) tienen la casilla **«Recordar
contraseña en el keychain del sistema»**. Al marcarla, Vaultix guarda la contraseña en
el gestor de credenciales de tu sistema operativo:

- **Linux:** Secret Service (GNOME Keyring, KWallet…)
- **macOS:** Llavero (Keychain)
- **Windows:** Credential Manager

La próxima vez elijas ese archivo, la contraseña se precargará en el campo. Puedes
dejar de recordarla desmarcando la casilla al desbloquear (Vaultix borra la entrada
guardada). Vaultix nunca copia la contraseña a disco por su cuenta: solo usa el
keychain del sistema.

### Coste de apertura

Cada apertura y cada guardado derivan la llave con **Argon2id** (el KDF del formato
KDBX). Con los parámetros de producción actuales esto toma **alrededor de medio
segundo a un segundo** en un equipo moderno: es el precio de la seguridad y es normal.

---

## 3. La interfaz

Con la bóveda abierta verás:

![Ventana principal de Vaultix](img/main-window.png)

- **Topbar:** buscador (`Ctrl+K` / `⌘K`), menú de **Seguridad**, selector de idioma
  (ES/EN), tema claro/oscuro, engranaje de **Ajustes**, **Documentación** (abre este
  manual dentro de la app, ver figura inferior) y, si hay una versión nueva, el aviso
  de actualización.
- **Sidebar:** categorías (Accesos, Finanzas, Identidad, Claves y cert., Notas y
  otros), **Todas**, **Favoritos**, las **carpetas** de tu bóveda KDBX (árbol
  anidado con contadores) y las **etiquetas** de tus entradas.
- **Lista de entradas:** título, subtítulo y plantilla de cada entrada.
- **Panel de detalle:** tarjeta de la entrada seleccionada con sus campos, botones de
  copiar/revelar, TOTP, enlaces y el panel Wi-Fi cuando aplica.

**Etiquetas:** al hacer clic en una etiqueta de la barra lateral se filtra la lista
por ella (se vuelve a hacer clic para limpiar el filtro). Con el clic derecho se
abre su menú: «Renombrar etiqueta…» la renombrada en todas las entradas de una vez
y «Eliminar etiqueta…» la borra de todas ellas (pide confirmación).

![Documentación in-app](img/docs-modal.png)

El botón **doble clic** sobre una entrada puede copiar su URL o abrirla en el
navegador (configurable en Ajustes → Gestión de entradas; por defecto no hace nada).

El **clic derecho** sobre una entrada abre un menú propio con: copiar el usuario,
copiar la contraseña, agregar o quitar de favoritos, editar y eliminar (este último
pide confirmación).

---

## 4. Entradas: crear, editar y eliminar

### Crear

1. Pulsa el botón de nueva entrada.
2. Elige una **plantilla** (hay 16 integradas, ver §5) y escribe un título.
3. Rellena los campos en el editor y guarda.

La plantilla se **autodetecta** también al abrir archivos creados con otras
aplicaciones: Vaultix infiere la plantilla por los campos característicos (SSID/BSSID
para Wi-Fi, campos `KPEX_PASSKEY_*` para passkeys, etc.).

### Carpetas

Para mover una entrada de carpeta, árrastrala desde la lista y suéltala sobre la
carpeta destino en la barra lateral (soltarla sobre la sección «Carpetas», fuera de
las carpetas, la devuelve a la raíz). También se cambia desde el selector «Carpeta»
del formulario de edición.

Los archivos KDBX organizan sus entradas en **carpetas** (grupos). Vaultix las
muestra como un árbol anidado en el sidebar:

- Haz clic en una carpeta para ver solo sus entradas; vuelve a hacer clic para
  quitarte el filtro.
- **Nueva carpeta** crea una carpeta; si hay una carpeta seleccionada, la nueva se
  crea dentro de ella, así puedes anidarlas.
- Al crear o editar una entrada, el selector **Carpeta** elige a cuál pertenece;
  **Raíz** la deja en el nivel superior.
- El **clic derecho** sobre una carpeta abre un menú con **Nueva subcarpeta**,
  **Renombrar**, **Clonar** (copia la carpeta con su contenido junto a la original)
  y **Eliminar** (pide confirmación y borra su contenido); en la papelera incluye
  además **Vaciar papelera**.

Las carpetas viven dentro del archivo KDBX, así que se conservan al abrir la bóveda
con KeePass, KeePassXC o KeePassDX.

### Editar

- Todos los campos de la plantilla son editables, más los **campos personalizados**
  que agregues (puedes añadir, quitar y reordenar).
- Los campos sensibles (contraseña, TOTP, secreto…) se muestran enmascarados; usa el
  botón de revelar para verlos y el de copiar para llevarlos al portapapeles.
- Los campos de texto no sensibles ofrecen **sugerencias de autocompletado** con
  valores ya usados en otras entradas (usuarios, correos, teléfonos…). Las
  contraseñas y otros secretos nunca se sugieren.
- El botón **Guardar** se deshabilita y muestra «Guardando cambios» hasta que el
  archivo se escribe por completo.

### Eliminar

Cada entrada tiene su acción de eliminar. Por defecto Vaultix pide **confirmación**
(ajuste «Pedir confirmación antes de eliminar una entrada» en Ajustes → Gestión de
entradas). La eliminación se persiste de inmediato en el archivo.

El formulario de edición ofrece dos botones: **Mover a la papelera** (reciclable,
recuperable con «Restaurar») y **Eliminar entrada** (definitivo, siempre con
confirmación). El menú contextual y el atajo de teclado mueven a la papelera.

### Papelera de reciclaje

Si el archivo tiene papelera (la crean KeePass, KeePassXC o KeePassDX y vive en el
propio KDBX), borrar una entrada **no la destruye**: la mueve a la papelera, que
aparece en el sidebar con su icono y contador, como en las otras aplicaciones.

- Borrar una entrada que ya está dentro de la papelera, o cuando el archivo no la
  tiene (o la tiene deshabilitada), sí la elimina **definitivamente**.
- Dentro de la papelera, el detalle de la entrada muestra **Restaurar**: la devuelve
  a la carpeta donde estaba antes de borrla (si se conoce en la sesión; si no, a la
  raíz).
- **Vaciar papelera** borra definitivamente todo su contenido (pide confirmación).
- Dentro de la papelera no se crean entradas nuevas, y como en KeePass no participa
  en la búsqueda ni en el Auto-Type.

### Guardado automático

No hay botón de «Guardar todo»: **cada operación se persiste sola** de forma atómica
(crear, editar, eliminar, cambiar de plantilla). Cierras la app o se va la luz a
mitad de nada: el archivo nunca queda a medias.

### Auto-Type

Pulsa `Ctrl/Cmd+Alt+A` (funciona con la app minimizada o en segundo plano) y se abre
un diálogo con las entradas del vault. Elige una y, tras 0,7 segundos, Vaultix
escribe en la ventana enfocada: **usuario, Tab y contraseña** (los campos
`username` o `user` y `password` de la plantilla de la entrada). Úsalo en cualquier
formulario de login: enfoca la ventana de destino, pulsa el atajo y elige la entrada.

Notas:

- En Linux usa XTest y requiere sesión **X11**; en **Wayland** no está soportado
  (el sistema no permite inyectar teclas sintéticas).
- En Windows y macOS la escritura admite el juego completo de caracteres unicode.
- El atajo es fijo; si el sistema operativo indica que ya lo ocupa otra aplicación,
  el diálogo no se abrirá.

---

## 5. Plantillas integradas

| Categoría | Plantillas |
| --- | --- |
| Accesos | Login (usuario, contraseña, URL, **TOTP**), Passkey, API key, Clave SSH |
| Finanzas | Tarjeta de crédito, Cuenta bancaria |
| Identidad | Identidad, Pasaporte, Licencia de conducir |
| Claves y cert. | Certificado, Códigos de recuperación, Licencia de software |
| Notas y otros | Nota segura, Base de datos, Wi-Fi, Personalizada |

Detalles que importan:

- **TOTP (plantilla Login):** pega el secreto o una URI `otpauth://`; Vaultix genera
  el código actual con cuenta regresiva. KeePassXC/KeePassDX lo leen como
  `TOTP Seed`.
- **Passkey:** se guarda en formato `KPEX_PASSKEY_*`, reconocido por KeePassXC y
  KeePassDX 4.2+ como passkey nativa.
- **Wi-Fi:** genera un **código QR `WIFI:`** descargable (para que el teléfono se
  conecte escaneándolo) y un botón **Conectar** que usa la conexión Wi-Fi del equipo
  (NetworkManager en Linux, `networksetup` en macOS, `netsh` en Windows). Si la red
  ya está configurada en el equipo, Vaultix te lo indica en lugar de repetir la
  conexión.
- **Personalizada:** plantilla en blanco para tus propios campos; puedes guardarla
  como plantilla reutilizable desde el diseñador de plantillas. Las plantillas del
  diseñador se persisten en el directorio de configuración del sistema y siguen
  disponibles en todas las bóvedas y sesiones.

---

## 6. Búsqueda y navegación

- El buscador de la topbar (`Ctrl+K` / `⌘K`, atajo configurable) filtra por **título,
  etiquetas y campos no sensibles**. Los campos sensibles nunca se indexan en la
  búsqueda.
- La sidebar filtra por **categoría**, **favoritos** y **etiquetas**.
- Marca una entrada como **favorita** para tenerla siempre a mano; el marcador viaja
  dentro del archivo y es visible (e inofensivo) en KeePassXC/KeePassDX.

---

## 7. Ajustes

Se abren con el engranaje de la topbar. Tienen cinco pestañas:

![Pestaña General de Ajustes](img/settings-general.png)

### General

- **Idioma:** Español o Inglés (por defecto se detecta el idioma del sistema; la
  elección manual se recuerda).
- **Tema:** claro u oscuro (también conmutable desde la topbar).
- **Iniciar Vaultix con el sistema:** registra la app en el inicio de sesión del SO
  (desactivado por defecto).
- **Abrir la última bóveda al iniciar:** si recordaste la contraseña en el keychain,
  desbloquea automáticamente la última bóveda usada al arrancar; si no, la deja
  preseleccionada (desactivado por defecto).
- **Mostrar entradas que vencen en:** al desbloquear, muestra un aviso con las
  entradas cuya fecha de vencimiento cae en ese plazo (desactivado por defecto).
- **Mostrar sugerencias de autocompletado en los campos:** activa las sugerencias con
  valores ya usados en otras entradas (activado por defecto).
- **Parámetros del KDF de la bóveda:** solo lectura (iteraciones, memoria,
  paralelismo) y el botón **«Re-derivar llave…»** para cambiarlos (ver §9).
- **Copias de seguridad:** activar/desactivar, directorio de destino, cantidad a
  conservar y formato del nombre (ver §8).

### Seguridad

![Pestaña Seguridad de Ajustes](img/settings-security.png)

- **Limpiar el portapapeles después de:** desactivado (por defecto), 10, 20, 30 o
  60 segundos. Al copiar un campo, Vaultix escribe una cadena vacía en el
  portapapeles cuando vence el tiempo elegido.
- **Bloquear por inactividad:** cierra la sesión de la bóveda tras ese tiempo sin
  actividad de teclado ni ratón (1, 5, 10, 15, 30 o 60 minutos; por defecto 15).
  «Desactivado» apaga el bloqueo por inactividad.
- **Bloquear la bóveda al minimizar la ventana:** al minimizar la ventana, la sesión
  de la bóveda se cierra (desactivado por defecto).
- **Bloquear la bóveda al bloquear la sesión del sistema:** cuando bloqueas la sesión
  de tu usuario en el sistema operativo, Vaultix cierra la sesión de la bóveda. La
  detección está disponible en Linux, macOS y Windows.
- **Agente SSH (equivalente funcional a KeeAgent, v1):** inicia un agente SSH local
  que expone las claves SSH ed25519 (formato PEM OpenSSH, sin passphrase) de la
  bóveda abierta en un socket unix; apunta `SSH_AUTH_SOCK` a la ruta que muestra. Se
  detiene solo al bloquear la bóveda. Solo Linux y macOS.
- **Ocultar TOTP en el detalle de la entrada** y **Ocultar las notas en el detalle de
  la entrada:** ocultan esos bloques del panel de detalle (útil al compartir pantalla);
  los datos siguen guardados en el archivo.

### Atajos

![Pestaña Atajos de Ajustes](img/settings-shortcuts.png)

- **Buscar en el vault** (`Ctrl/Cmd+K`) y **Bloquear la bóveda** (`Ctrl/Cmd+Shift+L`)
  funcionan en cualquier parte de la app. **Abrir ajustes** (`Ctrl/Cmd+,`) y **Abrir la
  documentación** (`Ctrl/Cmd+Shift+D`) también funcionan en cualquier parte y resultan
  útiles con la barra de herramientas oculta.
- Sobre la entrada seleccionada: **Nueva entrada** (`Ctrl/Cmd+N`), **Eliminar la
  entrada seleccionada** (`Ctrl/Cmd+Shift+Backspace`), **Copiar la contraseña**
  (`Ctrl/Cmd+Shift+C`), **Copiar el usuario** (`Ctrl/Cmd+Shift+U`) y **Alternar
  favorito** (`Ctrl/Cmd+Shift+F`). Estos se ignoran mientras escribes en un campo de
  texto para no pelear con el editor.
- Recorrido y edición: **Entrada siguiente** (`Alt+↓`), **Entrada anterior** (`Alt+↑`),
  **Editar entrada** (`Ctrl/Cmd+E`) y **Recargar la bóveda** (`Ctrl/Cmd+R`, fuerza la
  lectura del archivo desde el disco; el vigilante ya lo hace automáticamente ante
  cambios externos).
- Puedes grabar una combinación nueva (requiere `Ctrl`/`⌘` como modificadora),
  desactivar un atajo o volver al valor por defecto.
- El atajo global de **Auto-Type** (`Ctrl/Cmd+Alt+A`) funciona también con la app
  minimizada o en segundo plano; el resto necesita la ventana enfocada.

### Gestión de entradas

![Pestaña Gestión de entradas de Ajustes](img/settings-entries.png)

- **Pedir confirmación antes de eliminar una entrada** (activado por defecto). El
  atajo de eliminar respeta esta confirmación.
- **Acción de doble clic:** ninguna / copiar la URL / abrir en el navegador.

### Interfaz

![Pestaña Interfaz de Ajustes](img/settings-ui.png)

- **Tamaño de fuente:** pequeña, mediana (por defecto) o grande.
- **Estilo de botones del toolbar:** solo iconos (por defecto) o iconos con texto:
  muestra etiquetas junto a los iconos de la barra superior (idioma, tema,
  documentación, ajustes).
- **Mostrar contraseñas en color:** colorea la contraseña revelada según su fuerza
  (rojo → naranja → verde); activado por defecto.
- **Usar fuente monoespaciada para notas:** muestra los campos de texto largo (notas,
  claves privadas) con fuente monoespaciada.
- **Minimizar en vez de salir al cerrar la ventana:** cerrar la ventana oculta la app
  en lugar de terminarla (desactivado por defecto).
- **Ocultar la ventana al minimizarla:** al minimizar, la ventana desaparece y queda
  solo el icono de la bandeja; se vuelve a mostrar desde ahí (desactivado por defecto).
- **Mostrar el icono de la bandeja del sistema:** activa o desactiva el icono de la
  bandeja (desactivado solo si lo desmarcas; su menú permite mostrar u ocultar la
  ventana, bloquear la bóveda, abrir ajustes y documentación, y salir).
- **Mostrar la barra de herramientas:** al desmarcarla se oculta la topbar; ajustes y
  documentación siguen accesibles con los atajos `Ctrl/Cmd+,` y `Ctrl/Cmd+Shift+D` o
  desde el menú de la bandeja.
- **Restablecer ajustes por defecto…:** vuelve todos los ajustes a sus valores
  iniciales (pide confirmación antes de aplicar).

Opciones de KeePassXC que no aplican o llegan después: movilidad de la barra de
herramientas (la topbar de Vaultix es fija), barra de menús (Vaultix no tiene),
integración con navegadores, KeeShare y Secret Service (funciones enteras de
Fase 2/3).

**Bandeja del sistema:** Vaultix muestra un icono en la bandeja con cinco acciones:
mostrar u ocultar la ventana, bloquear la bóveda, abrir ajustes, abrir la documentación
y salir. Con la acción de doble clic
de una entrada en «abrir en el navegador», la ventana se oculta a la bandeja después de
abrir el enlace, siempre que la bandeja esté disponible en el entorno de escritorio.
El menú se traduce con el idioma de la interfaz y el icono puede desactivarse en
Ajustes → Interfaz.

Las preferencias de la interfaz se guardan en el perfil de la app
(`localStorage`); los ajustes de copias de seguridad y la llave recordada viven en el
directorio de configuración del sistema.

### Datos

Ajustes → **Datos** mueve el contenido de la bóveda fuera y dentro de Vaultix:

- **Exportar CSV:** copia todas las entradas a un CSV compatible con KeePassXC
  (columnas `Title`, `Username`, `Password`, `URL` y `Notes`). **Las contraseñas se
  exportan en texto plano:** guardá el archivo donde corresponda y borralo después.
- **Exportar JSON:** copia todas las entradas con fidelidad completa (campos
  personalizados, etiquetas, favoritos y plantilla). Sirve para respaldo o migración.
- **Importar CSV / Importar JSON:** añade las entradas del archivo al final de la
  bóveda abierta. El CSV exige la columna `Title` y crea cada fila con la plantilla
  *login*; el JSON debe ser uno exportado por Vaultix (o con la misma forma).

La importación no fusiona ni descarta duplicados: añade entradas nuevas y guarda la
bóveda (con copia de seguridad automática si está activada en Ajustes → General).

### Azure Key Vault (opcional)

Ajustes → **Azure Key Vault** conecta Vaultix con Azure Key Vault de forma opcional a
través de **Azure CLI** (`az`). La sesión la gestiona Azure CLI: al pulsar «Iniciar
sesión en Azure» se abre el navegador y `az` guarda la sesión en tu equipo. **Vaultix no
guarda credenciales de Azure** y la integración no afecta el modo sin conexión: si no
usás la pestaña, no ocurre nada.

Requisitos:

- [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) instalado (la
  pestaña te guía si falta).
- Sesión activa: «Iniciar sesión en Azure» desde la pestaña o `az login` en una terminal.

Qué podés hacer desde la pestaña:

- **Explorar:** elegí la suscripción (la predeterminada puede no tener vaults), ve los
  Key Vaults a los que tenés acceso y expandí cada uno para ver sus secretos (nombre y
  estado; los valores no se leen hasta que importás).
- **Buscar:** el campo «Buscar vaults y secretos…» filtra al instante por nombre de vault
  y de secreto (los vaults con coincidencias muestran un contador); si los secretos aún no
  están listados, «Buscar secretos en todos los vaults» explora los que faltan —con
  progreso, cancelación y caché— y marca los vaults coincidentes.
- **Filtrar dentro de un vault:** al expandir un Key Vault aparece «Filtrar secretos
  cargados…» — estrecha de forma instantánea la lista ya descargada (con contador
  `mostrados/total`), útil en vaults con muchos secretos; no vuelve a consultar Azure.
  Al escribir aparecen **sugerencias** con nombres de secretos cargados; elegir una deja
  el filtro en ese nombre.
- **Cambiar de cuenta:** «Cambiar cuenta» cierra la sesión de Azure CLI (`az logout`) y
  vuelve a mostrar el botón de inicio de sesión para elegir otra cuenta en el navegador.
- **Importar:** uno por uno, todos los de un vault o todos los de todos los vaults
  (secuencial, con progreso y cancelación; los secretos deshabilitados se saltan). Cada
  secreto crea una entrada con la plantilla *Secreto de Azure Key Vault*: valor
  protegido y copiable, Key Vault de origen, identificador (URL), content type, las
  **etiquetas (tags) del secreto** —como campo `Tags` y como tags de la entrada— y las
  fechas de Azure (creado, actualizado, activo desde y expira).
- **Actualizar:** si el secreto ya está importado (badge «importado»), el botón
  «Actualizar en la app» vuelve a leerlo desde Azure y actualiza la entrada;
  «Importar todos» también actualiza las ya importadas en vez de duplicar.
- **Subir secretos a Azure:** el formulario de edición de una entrada con plantilla
  *Azure Key Vault secret* tiene la sección «Azure Key Vault»: selectores de
  **Suscripción** y un buscador de **Key Vault** (como en la importación) que fijan el
  campo *Key Vault* de la entrada y guardan también la suscripción elegida (se usa al
  subir para pedir el token en el tenant correcto), y el botón «Subir a Azure Key
  Vault» escribe el valor actual (campo *Valor del secreto*) en ese Key Vault, con las
  etiquetas del campo *Tags* (pares nombre: valor, uno por línea), vía
  `az keyvault secret set --tags`. Requiere permisos de escritura en el vault de destino
  (p. ej. el rol *Key Vault Secrets Officer*); si no los tenés, se muestra el error de
  Azure tal cual. Ojo: el CLI `az` agrega la etiqueta `file-encoding` (utf-8 por
  defecto) en todo `secret set --file` y no se puede evitar desde ahí; Vaultix la
  **elimina automáticamente** justo después de escribir y la ignora al comparar y
  fusionar tags, así que no queda en tus secretos ni ensucia las comparaciones.
  Las entradas guardadas antes de este cambio se sanean solas: Vaultix quita la línea
  `file-encoding` del campo *Tags* al guardar la entrada (o al usar «Comparar y
  actualizar desde Azure» y guardar). Como KeePassDX y el mobile leen el KDBX directo,
  el tag desaparece de ahí al volver a sincronizar el vault.
  Si el valor no cambió y solo modificaste las etiquetas, **no se crea una versión
  nueva**: Vaultix las fusiona con las que ya existen en la cloud y las actualiza en la
  versión actual vía `az keyvault secret set-attributes` (avisa «Etiquetas actualizadas
  en la versión actual…»); si además las tags coinciden, avisa que el secreto ya está
  sincronizado.
  Tras una subida exitosa, Vaultix vuelve a leer el secreto y rellena en el formulario
  Identificador, Content type, fechas y Tags (incluida la `file-encoding`); se guardan al
  pulsar «Guardar cambios». El botón de copiar del valor también funciona en el
  formulario de edición.
  El botón «Comparar y actualizar desde Azure» compara la entrada local con el secreto de
  Azure (valor, etiquetas, content type, identificador y fechas): si coinciden avisa, y si
  difieren sobrescribe los campos del formulario con lo que hay en la cloud (la cloud es la
  fuente de verdad). Los cambios se guardan al pulsar «Guardar cambios».

Los valores solo salen de tu equipo a través de Azure CLI cuando importás (leer) o
agregás (escribir), y los secretos importados quedan cifrados en el `.kdbx` abierto.

---

## 8. Copias de seguridad

Antes de **cada** guardado (crear/editar/eliminar entradas o guardar la bóveda),
Vaultix puede copiar el archivo actual a un directorio de backups:

- **Directorio:** por defecto, el de la bóveda; configurable con selector.
- **Cantidad a conservar:** cuántas copias mantener; `0` conserva todas.
- **Formato del nombre:** admite los marcadores `{name}` (nombre de la bóveda),
  `{date}`, `{time}` y `{ext}`.

La rotación borra las copias más viejas y **nunca toca el archivo original**. Un fallo
al crear la copia jamás bloquea un guardado. La re-derivación de KDF (§9) crea además
su propia copia timestamped junto al archivo.

---

## 9. Seguridad

### Bloqueo

- **Manual:** atajo «Bloquear la bóveda» (`Ctrl/Cmd+Shift+L` por defecto).
- **Por inactividad:** menú **Seguridad** de la topbar. Timeout configurable
  (desactivado, 1, 5, 10, 15 por defecto, 30 o 60 minutos). Al cumplirse, la sesión
  se cierra y vuelve la pantalla de bloqueo.
- **Al bloquear la sesión del sistema:** si bloqueas tu sesión de escritorio,
  Vaultix se bloquea también (Linux, macOS y Windows).

Al bloquear, la llave derivada se descarta de la memoria; volver a entrar exige la
contraseña (o el keychain, si la recordaste).

### Re-derivar la llave (cambiar los parámetros del KDF)

Los parámetros de Argon2id quedan fijados en el archivo al crearlo. Desde
**Ajustes → General → Re-derivar llave…** puedes endurecer o aligerar el KDF
(iteraciones, MiB de memoria, paralelismo) sin cambiar tu contraseña:

1. Vaultix pausa la detección de cambios externos (y la recarga automática).
2. Crea una copia timestamped (`.kdbx.bak-<fecha>`) junto al archivo.
3. Re-cifra la bóveda con los nuevos parámetros y la guarda.
4. Si algo falla, restaura y te informa.

Los parámetros viajan en el propio archivo, así que KeePassXC y KeePassDX siguen
pudiendo abrirlo.

### Passkeys de la bóveda (desbloqueo con WebAuthn PRF)

Además de la contraseña maestra, la bóveda puede desbloquearse con una **passkey del
sistema** (teléfono con código QR, Windows Hello, Touch ID…):

1. Con la bóveda abierta, andá a **Ajustes → Seguridad → Passkeys de la bóveda** y
   pulsá **«Registrar passkey…»**. Se abre el navegador del sistema con la ceremonia
   WebAuthn; el proveedor de passkeys debe exponer la **extensión PRF**
   (`hmac-secret`) — no todas la expone (ver más abajo).
2. Vaultix pide al autenticador una salida PRF y con ella deriva una clave
   (HKDF-SHA256) que **envuelve con AES-256-GCM la contraseña maestra y el keyfile**
   de la bóveda. El blob queda en un sidecar `<archivo>.vaultix` junto al `.kdbx`,
   ligado al UUID de la bóveda y a la credencial (AAD); sin el sidecar y la salida PRF
   correcta, el blob es ilegible.
3. Para desbloquear, en la pantalla de bloqueo elegí el método **Passkey** y pulsá
   **«Usar passkey del teléfono»**: se abre el navegador, el autenticador devuelve la
   salida PRF, Vaultix desenvuelve la credencial y abre la bóveda.
4. **Quitar** elimina una passkey del sidecar; al revocar la última, el sidecar se
   borra.

**Elegí el proveedor correcto en el teléfono.** Al escanear el QR aparece la hoja de
passkeys del sistema y el proveedor elegido decide si la ceremonia funciona. Medido en
un S25 Ultra (One UI): **Samsung Pass no expone `hmac-secret`** y la ceremonia falla;
**Google Password Manager sí** (salida PRF de 32 bytes, verificada en el enrolado y en
el desbloqueo). Si aparecen varios proveedores, tocá **«Más opciones»** y elegí Google
Password Manager o una llave de seguridad con PRF (p. ej. YubiKey 5).

**Si la ceremonia falla**, probá **Ajustes → Seguridad → «Diagnosticar PRF…»**: es una
ceremonia de prueba que no toca la bóveda y reporta si el proveedor expone PRF al
registrar (`create`) y al autenticar (`assert`/`get`), junto con los flags del
autenticador.

Notas:

- La passkey **no reemplaza** a la contraseña maestra: la protege. Si perdés el acceso
  a la passkey, seguís pudiendo abrir la bóveda con contraseña o keyfile.
- Cada bóveda tiene su propia sal PRF y sus propias passkeys; el sidecar es por
  archivo `.kdbx`.
- Se usa el navegador del sistema (no la webview embebida) porque es el único con
  acceso aislado al autenticador del sistema.
- WebAuthn es tecnología Baseline (la soportan todos los navegadores modernos). La
  extensión PRF en Firefox funciona completa desde la v135 (parcial desde la v111);
  el enlace híbrido por QR, en cambio, es capacidad de los navegadores basados en
  Chromium.

### Cambios externos del archivo

Si otro programa (o tú desde KeePassXC) modifica el `.kdbx` abierto, Vaultix lo
detecta en ~2 segundos y **recarga el archivo automáticamente**, reutilizando la
llave ya derivada (no vuelve a pedir la contraseña). La selección se conserva y
las entradas se actualizan en pantalla.

Si hay cambios sin guardar en la bóveda o una edición en curso, en cambio, Vaultix
avisa y no recarga: tus cambios ganan y la versión externa se sobrescribe al
guardar. Para conservar la versión externa, cierra y vuelve a abrir la bóveda sin
guardar.

### Qué guarda Vaultix y dónde

- **En el archivo `.kdbx`:** todas tus entradas, cifradas con AES-256 y llave derivada
  por Argon2id de tu contraseña (+ keyfile opcional).
- **En el keychain del sistema:** solo la contraseña maestra, si marcaste «Recordar».
- **En el directorio de configuración de la app:** recientes (`recent.json`), ajustes
  de backups (`backups.json`) y preferencias de la interfaz. Nada más; sin telemetría.

---

## 10. Actualizaciones

Si hay una versión nueva, la topbar muestra un aviso con las opciones de
**comprobar** e **instalar** la actualización (el flujo depende del formato de
instalación; en Linux reutiliza el AppImage).

---

## 11. Solución de problemas

| Síntoma | Qué hacer |
| --- | --- |
| El AppImage no arranca: error de FUSE | Instala `libfuse2t64` o ejecuta `--appimage-extract-and-run`. |
| El AppImage no arranca: falta WebKit | Instala `libwebkit2gtk-4.1-0`. |
| «Contraseña o keyfile incorrectos» al abrir | Verifica la contraseña maestra y que el keyfile (raw o hex) sea el correcto. No hay recuperación sin contraseña: el cifrado es del formato. |
| La bóveda no abre tras moverla | Usa «Examinar…» para señalar la nueva ruta, o el archivo reciente si sigue en la lista. |
| El archivo parece dañado | Restaura la copia más reciente de tu directorio de backups (§8) o la copia timestamped creada por la re-derivación de KDF (§9). |
| «Recordar contraseña» no funciona | El keychain del sistema debe estar disponible (en Linux: sesión con Secret Service activo; en entornos sin keychain la casilla se deshabilita sola). |
| El aviso de cambios externos aparece sin razón | Ocurre si otro proceso toca el archivo; los guardados de Vaultix no lo disparan. Vaultix recarga solo; el aviso en lugar de recarga indica cambios sin guardar o una edición en curso. |
| La conexión Wi-Fi falla | Verifica que `nmcli` (Linux), `networksetup` (macOS) o `netsh` (Windows) estén disponibles y que la entrada tenga el SSID y la contraseña correctos. |

---

## 12. Compatibilidad con KeePassXC y KeePassDX

Vaultix lee y escribe KDBX 4.1 real: puedes abrir tus bóvedas en KeePassXC,
KeePassDX (Android) o KeePass clásico con las garantías del formato. El procedimiento
de verificación punto por punto está en [INTEROP-MATRIZ.md](INTEROP-MATRIZ.md),
incluyendo los comportamientos conocidos (marcadores `vaultix.*` visibles como
campos personalizados, etiquetas slugificadas, adjuntos binarios fuera de alcance en
esta fase).