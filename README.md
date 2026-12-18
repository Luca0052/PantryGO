# PANTRYGO — MVP v1.0

Aplicación móvil y web (Expo + TypeScript + Supabase) para administrar el inventario de alimentos del hogar, listas de compras y carga asistida por tickets con revisión obligatoria del usuario.

## Arquitectura del proyecto

El proyecto sigue una arquitectura limpia en capas con flujo de dependencias unidireccional (`presentation -> application -> domain <- infrastructure`):

- `src/domain/`: Entidades, constantes de negocio, parser argentino local de tickets por coordenadas `(X, Y)` (`ArgentineReceiptParser.ts`), errores de dominio/infraestructura y puertos (interfaces). Sin dependencias externas.
- `src/application/`: Casos de uso (Auth/Hogar con confirmación por correo y recuperación de contraseña, Inventario, Productos Básicos con reposición automática, Compras, Tickets y Recordatorios de vencimiento) y guardia de membresía por hogar (`HouseholdAccessGuard`).
- `src/infrastructure/`: Adaptadores concretos para Supabase (Auth con deep links de confirmación/recuperación, PostgreSQL, Storage privado), notificaciones locales (`expo-notifications` + bus en app para Web/Demo), modo Demo local en memoria (`src/infrastructure/demo/`), lector OCR 100% local en el dispositivo (`NativeMlKitOcrEngine`, `OnDeviceMlKitReceiptParserAdapter`, `StubReceiptParserAdapter`), validación fail-fast de entorno (`env.ts`) y logging estructurado con redacción de PII/secretos (`StructuredLogger.ts`).
- `modules/pantrygo-ocr/`: Módulo nativo local de Expo para Android con Google ML Kit empaquetado (`com.google.mlkit:text-recognition:16.0.1`), sin API keys ni consumo externo de tokens.
- `src/presentation/`: Validación y sanitización de entradas (`Zod`), tokens visuales, textos (`es-AR`), contexto DI, diálogos multiplataforma (`ActionDialog`), barras de feedback con deshacer (`Snackbar`), componentes reutilizables y pantallas Expo Router en `src/app/`.
- `supabase/migrations/`: Esquema PostgreSQL inicial (`0001_initial_schema.sql`), tabla de productos básicos por hogar (`0002_household_essentials.sql`), hogar compartido, endurecimiento RLS, privilegios mínimos y vencimiento de acceso temporal (`0003`–`0006`).
- `tests/`: Pruebas unitarias (`tests/unit/`) e integración (`tests/integration/`).

## Requisitos previos

- Node.js 20+ y npm

## Opción 1: Prueba rápida en Modo Demo local + Navegador Web (sin Supabase)

Ideal para inspeccionar y probar la interfaz desde tu PC en segundos, con datos precargados en memoria (alimentos, vencimientos, lista de compras y ticket de ejemplo):

1. Instalá dependencias:
   ```bash
   npm install
   ```
2. (Opcional) Si querés entrar directo al Modo Demo sin pasar por la pantalla de aviso de configuración, creá un archivo `.env` con:
   ```env
   EXPO_PUBLIC_DEMO_MODE=true
   ```
   *(Si no creás `.env`, la pantalla inicial también te mostrará el botón **"Probar Modo Demo local"** para activarlo con un clic).*
3. Iniciá Expo Web:
   ```bash
   npm run web
   ```
4. Abrí `http://localhost:8081` en Chrome/Edge y activá la vista móvil (`F12` → barra de dispositivos).

## Opción 2: Configuración completa con Supabase

1. Copiá `.env.example` a `.env` y configurá:
   - `EXPO_PUBLIC_DEMO_MODE=false`
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `EXPO_PUBLIC_OCR_PROVIDER_MODE`: usar `mlkit` (por defecto, OCR 100% local en Android con Google ML Kit sin API keys) o `stub` para desarrollo web sin dispositivo Android.
2. Aplicá las migraciones SQL en orden en el **SQL Editor** de tu proyecto Supabase:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_household_essentials.sql`
   - `supabase/migrations/0003_household_sharing.sql`
   - `supabase/migrations/0004_security_and_rls_hardening.sql`
   - `supabase/migrations/0005_table_privileges.sql`
   - `supabase/migrations/0006_sharing_durations_and_access_expiry.sql`
3. En **Authentication → URL Configuration → Redirect URLs** de Supabase, agregá las rutas de retorno para confirmación de correo y recuperación de contraseña:
   - `pantrygo://login`
   - `pantrygo://reset-password`
   - `http://localhost:8081/login`
   - `http://localhost:8081/reset-password`
4. Ejecutá `npm start` (para desarrollo local) o compilá la APK Android con EAS Build para usar el lector nativo de ML Kit.

## Opción 3: Compilar APK instalable de Android con EAS Build

Para generar un `.apk` directo (sin Google Play) conectado a tu proyecto Supabase y compartirlo entre celulares Android:

1. Verificá tu sesión de Expo y vinculá el proyecto:
   ```bash
   npx --yes eas-cli@latest whoami
   npx --yes eas-cli@latest init
   ```
2. Asegurate de que el perfil `preview` en `eas.json` apunte a las variables públicas `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` (nunca llaves privadas) y tenga `"buildType": "apk"`.
3. Ejecutá el build en la nube de EAS:
   ```bash
   npx --yes eas-cli@latest build -p android --profile preview
   ```
4. Escaneá el código QR o abrí el enlace del artefacto `.apk` desde cada teléfono Android para instalarlo.
5. Para enviar cambios futuros de interfaz/lógica **sin volver a instalar el `.apk`** (actualización OTA con EAS Update):
   ```bash
   npx --yes eas-cli@latest update --channel preview --message "Descripción del cambio"
   ```
   Los celulares con el `.apk` instalado reciben el cambio al reabrir la app o tocando **"Buscar actualizaciones de la app"** en la pestaña **Cuenta**.

## Comandos de verificación

- `npm run typecheck`: Verificación estricta de TypeScript (`tsc --noEmit`).
- `npm run test:unit`: Ejecuta pruebas unitarias de dominio, aplicación y presentación.
- `npm run test:integration`: Ejecuta pruebas de integración de infraestructura y modo demo.
- `npm test`: Ejecuta toda la suite de Jest.
- `npm run web`: Inicia la app en el navegador con Expo Web.
