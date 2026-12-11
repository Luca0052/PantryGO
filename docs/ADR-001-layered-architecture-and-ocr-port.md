# ADR-001: Arquitectura en capas con Expo Router y puerto intercambiable de OCR/IA

- **Estado:** Aceptado
- **Fecha:** 2026-12-10

## Contexto

PANTRYGO requiere combinar una app móvil React Native (Expo Router) con persistencia segura en Supabase (PostgreSQL + RLS + Storage privado) y un pipeline de interpretación de tickets cuyo proveedor de OCR/IA pueda cambiarse sin reescribir la lógica del producto.

## Decisión

1. **Separación estricta en `src/`:**
   - Se utiliza `src/app/` como punto de entrada de Expo Router (capa de presentación) y se separa toda la lógica en `src/domain/`, `src/application/`, `src/infrastructure/` y `src/presentation/`.
   - `src/domain/` no importa SDKs de Supabase, Expo, Zod ni variables de entorno.
2. **Validación en bordes y doble barrera de seguridad:**
   - Las entradas del usuario se validan y sanitizan en `src/presentation/validation/inputSchemas.ts` antes de llegar a `src/application/`.
   - La autorización por hogar se verifica tanto en `HouseholdAccessGuard` (aplicación), en la Edge Function `process-receipt`, y en políticas RLS de PostgreSQL (`public.is_household_member`).
3. **Puerto `ReceiptParserPort` y adaptadores duales:**
   - La app depende únicamente de `ReceiptParserPort`.
   - Se provee `EdgeFunctionReceiptParserAdapter` (producción, con `GEMINI` u `OPENAI_COMPATIBLE` configurado por variables de entorno en servidor para no exponer claves en el cliente) y `StubReceiptParserAdapter` (desarrollo local y pruebas deterministas).
4. **Confirmación explícita e idempotencia:**
   - Ni los tickets ni los ítems completados en la lista de compras modifican el inventario automáticamente.
   - Se usan claves `idempotency_key` únicas por hogar para evitar duplicados ante reintentos de red o doble toque.

## Consecuencias

- Las reglas de negocio (no inferir vencimientos, consumos parciales, máquina de estados de tickets) se prueban en milisegundos sin red ni emulador.
- Cambiar de proveedor de OCR/IA o de almacenamiento solo requiere reemplazar el adaptador correspondiente en `src/infrastructure/` o `supabase/functions/process-receipt/`.
