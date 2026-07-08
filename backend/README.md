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

## Próximos pasos sugeridos

- Agregar rutas PUT para editar transacciones/categorías.
- Agregar endpoint de resumen (totales por mes, por categoría, balance).
- Agregar autenticación si el portal deja de ser 100% local.
