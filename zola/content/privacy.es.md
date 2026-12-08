+++
title = "Política de privacidad"
description = "Qué información envía llll-ll.com a servicios externos y qué guarda en tu navegador."
template = "info.html"
+++

llll-ll.com (este sitio) está gestionado por kako-jun. Esta página describe qué se envía a servicios externos y qué se guarda en tu navegador al usarlo. Se aplica a llll-ll.com. Las apps y los sitios externos enlazados desde aquí se rigen por sus propias condiciones.

## Alojamiento y medición de visitas (Cloudflare)

Este sitio se sirve mediante Cloudflare Pages. Al abrir una página se envían a Cloudflare tu dirección IP, información del navegador (User-Agent) y otros datos de la solicitud. Las páginas servidas cargan además el script de medición de Cloudflare Web Analytics (`static.cloudflareinsights.com`). Consulta la [Política de privacidad de Cloudflare](https://www.cloudflare.com/privacypolicy/).

## Contador de visitas y tablones (Nostalgic)

El contador de visitas y los tablones usan [Nostalgic](https://nostalgic.llll-ll.com/), un servicio también gestionado por kako-jun (`nostalgic.llll-ll.com` y `api.nostalgic.llll-ll.com`).

- **Contador de visitas** (página principal): al abrir la página se envía una solicitud para contar la visita. Para no contar dos veces a la misma persona, se guarda un valor hash generado a partir de tu dirección IP, User-Agent y la fecha. La dirección IP también se usa temporalmente para limitar el exceso de solicitudes.
- **Tablón** (página principal): al publicar, el nombre, el mensaje y las opciones que elijas se guardan y se muestran públicamente. Junto con el mensaje se guarda un valor hash generado a partir de tu dirección IP, User-Agent y la fecha, para reconocer al autor al editar o borrar y para limitar publicaciones seguidas. No escribas datos personales en tus mensajes.
- **Comentarios de artículos**: las páginas de artículos con comentarios cargan el tablón como imagen desde Nostalgic. Se publica en el sitio de Nostalgic.

Solo puedes editar o borrar tu mensaje el mismo día (UTC), desde la misma dirección IP y el mismo navegador. En otros casos, solicítalo a través de la [página de contacto](/es/about/).

## Otros servicios externos

- **Google Fonts**: el tablón de la página principal carga una fuente desde Google (`fonts.googleapis.com` y relacionados). Consulta la [Política de privacidad de Google](https://policies.google.com/privacy).
- **Relays de Nostr**: para mostrar las últimas publicaciones de mypace, la página principal se conecta desde tu navegador a `relay.damus.io`, `nos.lol` y `relay.primal.net`. Los operadores de estos relays reciben tu dirección IP y otros datos de conexión.
- **YouTube**: algunos artículos incrustan videos de `www.youtube-nocookie.com`. Al cargarlos o reproducirlos se envían datos a Google.
- **Imágenes de apps**: algunas páginas de detalle de apps, y la ventana emergente de una app abierta desde la página principal, cargan imágenes desde `raw.githubusercontent.com` (GitHub) y `storage.googleapis.com` (Google). Al cargarlas, estos servicios reciben tu dirección IP y otros datos de conexión.

## Información guardada en tu navegador

Este sitio usa el `localStorage` de tu navegador para los siguientes ajustes. Los programas de este sitio no envían estos valores a ningún servidor. Puedes eliminarlos borrando los datos del sitio en tu navegador.

- `llll-theme`: el tema claro u oscuro que elegiste.
- `llll-lang`: el idioma de la interfaz. Se guarda cuando eliges un idioma y también automáticamente, según el idioma de tu navegador, la primera vez que abres la página principal en inglés.

Los programas de este sitio no escriben cookies. El tratamiento de datos por parte de los servicios externos se describe en sus propias políticas.

## Publicidad

Actualmente este sitio no muestra publicidad. Si llega a mostrarla, se aplicará lo siguiente.

- Proveedores externos, incluido Google, usan cookies para publicar anuncios según tus visitas anteriores a este sitio o a otros sitios web.
- El uso de cookies publicitarias permite a Google y a sus socios mostrarte anuncios según tus visitas a este sitio y/o a otros sitios de Internet.
- Puedes desactivar la publicidad personalizada en la [Configuración de anuncios de Google](https://adssettings.google.com/). También puedes desactivar el uso de cookies para publicidad personalizada de algunos proveedores externos en [aboutads.info](https://www.aboutads.info/choices/).
- Consulta [Cómo usa Google la información de sitios o apps que utilizan sus servicios](https://policies.google.com/technologies/partner-sites).

## Cambios y contacto

Esta política puede actualizarse cuando cambie el sitio. Para consultas, visita [Acerca de y contacto](/es/about/).

Última actualización: 2026-12-08
