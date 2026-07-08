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

## Notas de diseño

- El monto (`amount`) se guarda en **centavos** (INTEGER) para evitar
  errores de precisión con números decimales. El endpoint POST recibe
  el monto en formato normal (ej. `1500.50`) y lo convierte internamente.
- `PRAGMA foreign_keys = ON;` se ejecuta en cada conexión porque SQLite
  no lo activa por defecto ni lo persiste en el archivo `.sqlite`.
- La FK `category_id` usa `ON DELETE RESTRICT` para impedir borrar una
  categoría que ya tiene transacciones asociadas (protege el historial).

## Backup automático a Google Drive

1. Crea/obtén `credentials.json` (ver instrucciones detalladas más abajo)
   y colócalo en la raíz del proyecto.
2. Crea una carpeta en Google Drive, compártela con el `client_email`
   que aparece dentro de `credentials.json` (rol "Editor"), y copia el
   ID de la carpeta desde la URL.
3. Define el ID como variable de entorno antes de arrancar:

   ```bash
   DRIVE_FOLDER_ID=tu_id_de_carpeta npm start
   ```

4. Cada `POST` o `DELETE` exitoso sobre `/api/transactions` agenda un
   backup 5 segundos después (debounce). Si el proceso se cierra antes
   de que pase ese tiempo, el backup pendiente NO se ejecuta (aceptable
   para uso local; en producción conviene sumar un backup periódico con
   `node-cron`).

## Próximos pasos sugeridos

- Agregar rutas PUT para editar transacciones/categorías.
- Agregar endpoint de resumen (totales por mes, por categoría, balance).
- Agregar autenticación si el portal deja de ser 100% local.
