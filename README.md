# Falta uno

Tablón para encontrar dúo o equipo de League of Legends. Página estática (`index.html`) y tres funciones en `api/`.

## Ponerla en marcha en Vercel

1. En Vercel, **Add New > Project** e importa este repositorio. Framework: **Other**. Pulsa **Deploy**.
2. En el proyecto, abre **Storage**, crea una base **Redis** (Upstash u otro proveedor, plan gratis) y conéctala al proyecto. Vercel añade solo sus variables.
3. En **Deployments**, vuelve a desplegar para que la web lea esas variables.

## Rango y servidor automáticos (opcional)

Añade `RIOT_API_KEY` en **Settings > Environment Variables** y vuelve a desplegar. No subas nunca la clave al repositorio.

## Cómo funciona

- Cada navegador guarda una clave secreta y solo con ella se edita o retira su anuncio. Si se borran los datos del navegador, el anuncio ya no se puede editar y deja de verse a los 3 días.
- El Riot ID no se verifica: alguien podría escribir el de otra persona.
- Hay límite de publicaciones por conexión para frenar el spam.
