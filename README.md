# Banco de Taller

Demo de un SaaS multi-tenant para talleres argentinos de audio e instrumentos, celulares y electrodomésticos. Cada taller tiene su propia bandeja, clientes, presupuestos y equipo de técnicos.

El recorrido cubre recepción, diagnóstico, presupuesto, decisión del cliente, reparación o devolución, y entrega. El panel usa React, TypeScript, Vite, Tailwind, componentes shadcn/ui y TanStack Query v5. La API usa Express en Netlify Functions. Las funciones de Postgres validan las transiciones y Supabase Auth identifica a los usuarios del panel.

[Video del recorrido con datos ficticios](docs/demo.webm)

## Probar en local

Requiere Node.js 22.18 o posterior.

```sh
npm ci
npm run dev
```

Abrí [el panel local](http://127.0.0.1:5173) y elegí **Entrar como admin**. La terminal muestra el enlace público de muestra. El proceso carga dos talleres ficticios y ejecuta las migraciones sobre Postgres embebido en memoria. Al reiniciarlo, recupera los datos iniciales.

| Cuenta local | Permisos |
| --- | --- |
| `admin@bancodetaller.example` | Ambos talleres. Incluye edición del nombre comercial y WhatsApp. |
| `manager@bancodetaller.example` | La Frecuencia. Recibe, asigna, presupuesta y entrega. |
| `tecnico@bancodetaller.example` | La Frecuencia. Accede a sus órdenes asignadas y registra diagnóstico, notas y avance. |
| `tecnico2@bancodetaller.example` | Técnico de ambos talleres, con asignaciones separadas. |

La contraseña de estas cuentas locales es `taller-demo-2026`. Para la demo alojada el script usa la contraseña privada que se defina en `DEMO_PASSWORD`.

## Seguimiento

El enlace público funciona sin cuenta. Expone el taller, el estado y la versión del presupuesto preparada para el cliente. El nombre del cliente, su contacto, equipo, serie y notas se consultan en el panel. Postgres guarda el hash del token y elimina el acceso en la misma transacción que confirma la entrega. Emitir otro enlace invalida el anterior. La decisión se registra una sola vez para la versión mostrada.

Los botones de WhatsApp aparecen al cargar un número de contacto argentino en la ficha del cliente o en los datos del taller. Para la muestra alojada, `DEMO_WHATSAPP` debe ser un número de prueba propio que pueda publicarse.

## Desplegar la demo alojada

1. Creá un proyecto de Supabase dedicado a la demo y desactivá el alta pública en Authentication. Ejecutá `supabase init` una vez y aplicá las migraciones con `supabase link --project-ref <ref>` y `supabase db push --remote`. [Migraciones de Supabase](https://supabase.com/docs/guides/deployment/database-migrations)
2. Copiá `.env.example` a `.env`. Cargá la URL y clave publicable en ambas variantes indicadas en el archivo. Guardá la clave secreta solo en `SUPABASE_SECRET_KEY`. Configurá una contraseña de demo de al menos 14 caracteres. Ejecutá `npm run demo:seed -- --confirm-demo` y conservá en privado las credenciales del panel. El script imprime el camino de la orden pública de muestra.
3. Vinculá el sitio de Netlify a este repositorio o prepará un despliegue manual con Netlify CLI. En el sitio configurá las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` para la compilación, y `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY` para Functions. Con un sitio ya vinculado y variables disponibles, usá `netlify deploy --build --prod`. [Netlify CLI](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/)
4. Abrí en incógnito el seguimiento de muestra y verificá que el panel solicite inicio de sesión. Conservá abierta la orden de muestra con su presupuesto ya aprobado. Usá otra orden para probar aprobación, entrega y vencimiento.

Para desarrollar contra un proyecto de prueba configurado, ejecutá `npm run dev -- --supabase`.

## Verificación

```sh
npm test
npm run build
npm run test:browser
```

Las pruebas de API levantan su propia base embebida. La prueba de navegador necesita la demo local en `127.0.0.1:5173`. En Windows usa Edge. Para grabar el recorrido, instalá el codificador con `npx playwright install ffmpeg` y ejecutá `npm run test:browser -- --video=docs/demo.webm`. En otros sistemas, instalá Chromium con `npx playwright install chromium`.
