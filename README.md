# Falta uno

Tablón para encontrar dúo o equipo de League of Legends. Página estática (`index.html`) y tres funciones en `api/`.

## Ponerla en marcha en Vercel

1. En Vercel, **Add New > Project** e importa este repositorio. Framework: **Other**. Pulsa **Deploy**.
2. En el proyecto, abre **Storage**, crea una base **Redis** (Upstash u otro proveedor, plan gratis) y conéctala al proyecto. Vercel añade solo sus variables.
3. En **Deployments**, vuelve a desplegar para que la web lea esas variables.

## Opcional: variables en **Settings > Environment Variables**

Añádelas y vuelve a desplegar. No subas nunca estas claves al repositorio.

- `RIOT_API_KEY`: servidor y rango reales al escribir el Riot ID.
- `ADMIN_KEY`: clave inventada por ti, de 10 caracteres o más, para entrar en `/moderar.html`.
- `DISCORD_CLIENT_ID` y `DISCORD_CLIENT_SECRET`: entrada con Discord. En discord.com/developers crea una aplicación y añade en **OAuth2 > Redirects** `https://TU-DOMINIO/api/discord`.

## Cómo funciona

- Cada navegador guarda una clave secreta y solo con ella se edita su anuncio. Con un código o con Discord, varios navegadores comparten cuenta.
- Match: dos personas apuntadas la una a la otra. En un equipo de 5, el match ocupa el hueco.
- Mensajes: dos por persona y conversación, sin enlaces. Se guardan sin cifrar y dejan de verse a los 3 días.
- Valoraciones: solo en positivo y a partir de 20 minutos después del match.
- Reportes: con tres, desde conexiones distintas, el anuncio se oculta hasta revisarlo en `/moderar.html`.
- Avisos: las claves se crean solas y se guardan en la base de datos.
- El Riot ID no se verifica: alguien podría escribir el de otra persona.
