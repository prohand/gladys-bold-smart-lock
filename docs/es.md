# Bold Smart Lock

Desbloquee y bloquee sus cerraduras inteligentes Bold desde Gladys, siga su estado y su nivel de batería, y úselas en sus escenas y paneles.

## Requisitos

- Una cerradura Bold instalada y funcionando en la app Bold.
- Un **Bold Connect** cerca de la cerradura: las cerraduras Bold solo hablan Bluetooth, así que Gladys las alcanza a través de la nube de Bold y el Bold Connect. Sin él, la cerradura aparece en Gladys (batería incluida) pero no puede abrirse a distancia.
- El permiso de **apertura remota** de la cerradura para su cuenta Bold.
- Un **client ID** y un **client secret** de API proporcionados por Bold. Bold los facilita a petición a su soporte (como para Home Assistant): solicite un «acceso a la API OAuth» para uso personal.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Bold Smart Lock** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

1. Abra la pestaña **Configuración** de la integración.
2. Haga clic una primera vez en **Conectar**, incluso sin credenciales: el estado de la conexión muestra entonces la **URI de redirección** de su Gladys. Désela al soporte de Bold con su solicitud: Bold la registra con su client ID.
3. Introduzca el **client ID** y el **client secret** recibidos de Bold y **guarde**.
4. Haga clic en **Conectar**: se abre la página de Bold. Inicie sesión con su cuenta Bold y autorice a Gladys.
5. De vuelta en Gladys, el estado indica «conectado» y sus cerraduras aparecen en la pestaña **Descubrimiento**: añádalas.

Otros ajustes:

- **Intervalo de actualización**: frecuencia de lectura de la batería y del Bold Connect (15 minutos por defecto, 5 minutos como mínimo: Bold limita el número de solicitudes).
- **Umbral de batería baja**: nivel por debajo del cual se activa el disparador «Batería baja de una cerradura Bold» (20 % por defecto).

El botón **Probar la conexión Bold** lee la nube de Bold al instante e indica cuántas cerraduras encontró, o por qué falló.

## Uso

Cada cerradura es un dispositivo de Gladys con dos funciones:

- **Cerradura**: al desbloquearla (Gladys pide a Bold una apertura remota), la puerta queda abierta durante el tiempo fijado en la app Bold y luego se bloquea sola. Bloquéela para acortar la apertura. Bold no informa de la posición del pestillo: como en Home Assistant, el estado es «desbloqueada» durante el tiempo de apertura y «bloqueada» el resto del tiempo.
- **Batería**: el nivel de batería en %, medido por la cerradura.

En las tarjetas de los dispositivos, la insignia muestra **nube** cuando un Bold Connect alcanza la cerradura, **inaccesible** cuando ninguno lo hace, y un punto naranja cuando su cuenta no puede abrir la cerradura a distancia.

## Escenas y paneles

**Disparadores de escena**

- **Batería baja de una cerradura Bold**: la batería de una cerradura baja del umbral de la configuración. Filtro: la cerradura. Variable: `battery_level` (%).
- **Cambio de accesibilidad de una cerradura Bold**: una cerradura pasa a estar accesible o inaccesible a través de su Bold Connect. Filtros: la cerradura, el nuevo estado (accesible, inaccesible). Variable: `status` (`online` u `offline`).

Un reinicio de la integración no es un evento: los disparadores se activan con un cambio observado entre dos lecturas de la nube de Bold.

**Acciones de escena**

- **Desbloquear una cerradura Bold**: salidas `unlocked` (sí/no), `activation_seconds` y `error` (vacío si funcionó). Un rechazo de Bold (sin Bold Connect, demasiadas solicitudes…) no detiene la escena: compruebe `unlocked` en los pasos siguientes.
- **Bloquear una cerradura Bold**: salidas `locked` y `error`.
- **Actualizar las cerraduras Bold**: lee la nube al instante; salidas `lock_count` y `error`.

**Widget de panel**

El widget **Cerradura Bold** muestra la cerradura elegida: su estado y su batería (en directo), si su Bold Connect está en línea, el permiso de apertura remota, el estado del firmware, y los botones **Desbloquear** (con confirmación) y **Bloquear**.

## Privacidad y seguridad

El client secret y los tokens de Bold se guardan en la configuración de Gladys de la integración y nunca se escriben en los registros. La integración solo habla con `api.boldsmartlock.com`, por HTTPS.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-bold-smart-lock/issues).
