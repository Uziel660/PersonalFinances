# Backend - Portal de Finanzas Personales

## Instalación

```bash
npm install
```

## Ejecutar

```bash
npm start        # producción
npm run dev       # desarrollo (con nodemon, recarga automática)
```

El servidor levanta en `http://localhost:3000` y crea automáticamente el
archivo `database.sqlite` en la raíz del proyecto la primera vez que corre.

## Endpoints disponibles

| Método | Ruta                        | Descripción                                   |
|--------|-----------------------------|------------------------------------------------|
| GET    | /api/categories             | Lista todas las categorías                     |
| POST   | /api/categories             | Crea una categoría                             |
| GET    | /api/transactions           | Lista transacciones (con filtros ?type, ?category_id) |
| POST   | /api/transactions           | Crea una transacción                           |
| DELETE | /api/transactions/:id       | Elimina una transacción por id                 |

## Seguridad

La API no tiene usuarios ni sesiones: quien pueda alcanzarla puede leer y
modificar todas las finanzas y disparar backups a Google Drive. Por eso:

- **Solo escucha en `127.0.0.1`** por defecto. Cambia `HOST` únicamente si sabes
  lo que haces, y en ese caso define también `API_TOKEN`.
- **`API_TOKEN` (opcional)**: si se define, toda petición debe llevar la cabecera
  `x-api-token`. El frontend lo envía automáticamente usando `BACKEND_API_TOKEN`.
- **CORS restringido** a `localhost` (puertos 3000-3002). Amplíalo con
  `ALLOWED_ORIGINS` si sirves el frontend en otro origen. Un `origin: '*'`
  permitiría a cualquier web que visites leer tus finanzas desde tu navegador.
- **Nunca subas `.env` ni `credentials.json`** al repositorio (ya están en
  `.gitignore`). Usa `.env.example` como plantilla.

## Notas de diseño

- El monto (`amount`) se guarda en **centavos** (INTEGER) para evitar
  errores de precisión con números decimales. El endpoint POST recibe
  el monto en formato normal (ej. `1500.50`) y lo convierte internamente.
- `PRAGMA foreign_keys = ON;` se ejecuta en cada conexión porque SQLite
  no lo activa por defecto ni lo persiste en el archivo `.sqlite`.
- La FK `category_id` usa `ON DELETE RESTRICT` para impedir borrar una
  categoría que ya tiene transacciones asociadas (protege el historial).
