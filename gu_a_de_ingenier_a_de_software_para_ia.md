# Guía de Estándares de Ingeniería de Software y Arquitectura

Este documento define las reglas, principios y convenciones que deben seguirse estrictamente al diseñar, escribir, refactorizar o revisar código en este proyecto.

---

## 1. Filosofía y Principios Fundamentales

* **Separación de Responsabilidades (SoC):** Aislar siempre la lógica de negocio pura de los detalles de infraestructura (bases de datos, frameworks, red, UI).
* **SOLID (Prioridad en S y D):**
  * **Single Responsibility:** Cada módulo, clase o función debe tener una única razón para cambiar.
  * **Dependency Inversion:** Los módulos de alto nivel no deben depender de módulos de bajo nivel; ambos deben depender de abstracciones (interfaces/contratos).
* **KISS (Keep It Simple, Stupid):** Preferir siempre la solución más simple, directa y legible. Evitar la sobreingeniería.
* **YAGNI (You Aren't Gonna Need It):** No implementar funcionalidades, abstracciones ni patrones complejos "por si acaso" se necesitan en el futuro.
* **DRY (Don't Repeat Yourself) con criterio:** Evitar duplicar reglas de negocio. Sin embargo, es preferible tolerar cierta duplicación menor de código antes que crear una abstracción prematura y rígida (Regla de Tres: abstraer recién a la tercera repetición).

---

## 2. Arquitectura y Estructura de Carpetas

La estructura debe reflejar el **dominio del problema** (qué hace el sistema) y no el framework utilizado.

```text
proyecto/
├── src/
│   ├── domain/           # Entidades, Value Objects, reglas de negocio puras y puertos (interfaces). SIN dependencias externas.
│   ├── application/      # Casos de uso / servicios de aplicación. Orquesta el flujo usando el dominio y las interfaces.
│   ├── infrastructure/   # Implementaciones concretas: repositorios de BD, clientes HTTP, sistema de archivos, librerías de terceros.
│   └── presentation/     # Puntos de entrada: controladores REST/GraphQL, rutas, CLI, componentes de UI.
├── tests/                # Pruebas automatizadas replicando la estructura exacta de src/
│   ├── unit/             # Pruebas rápidas y aisladas de domain/ y application/
│   └── integration/      # Pruebas con BD real/en memoria, APIs y adaptadores
├── docs/                 # Documentación técnica y ADR (Architecture Decision Records)
├── scripts/              # Automatización, semillas de BD (seeds), tareas de mantenimiento
├── .env.example          # Plantilla documentada de variables de entorno (NUNCA valores reales)
├── .gitignore            # Exclusión de dependencias, builds, logs y secretos
└── README.md             # Instrucciones claras de instalación, configuración y ejecución
```

### Reglas de Dependencia y Escalabilidad
1. **Flujo unidireccional:** `presentation` $\rightarrow$ `application` $\rightarrow$ `domain` $\leftarrow$ `infrastructure`.
2. **Aislamiento del Dominio:** La carpeta `domain/` jamás debe importar librerías de base de datos, frameworks web ni variables de entorno.
3. **Modularización por Funcionalidad (Vertical Slicing):** Si el proyecto crece y abarca múltiples subdominios claros (ej. `auth`, `billing`, `inventory`), agrupar por módulo funcional primero y aplicar las capas internamente en cada módulo.

---

## 3. Estándares de Código Limpio (Clean Code)

* **Nombres con intención:** Usar nombres descriptivos para variables, funciones y clases que revelen qué hacen sin necesidad de comentarios.
  * *Mal:* `const d = 86400;`, `function proc(u)`
  * *Bien:* `const SECONDS_IN_A_DAY = 86400;`, `function deactivateExpiredUser(user)`
* **Funciones pequeñas y enfocadas:** Una función idealmente debe hacer una sola cosa, tener un único nivel de abstracción y no superar las 20-30 líneas.
* **Evitar "Magic Numbers" y "Magic Strings":** Extraer valores literales repetidos o con significado de negocio a constantes nombradas o `enums`.
* **Cláusulas de Guarda (Early Return):** Evitar el anidamiento profundo de `if/else` validando los casos de error o borde al inicio de la función y retornando temprano.
* **Inmutabilidad por defecto:** Preferir estructuras de datos inmutables y evitar mutar argumentos recibidos por parámetro para prevenir efectos secundarios (*side effects*) ocultos.
* **Tipado estricto:** Aprovechar al máximo el sistema de tipos del lenguaje utilizado (TypeScript, Python type hints, Go, Rust, etc.). Evitar tipos genéricos inseguros como `any`.

---

## 4. Manejo de Errores y Observabilidad

* **Prohibido silenciar errores:** Nunca dejar bloques `catch` vacíos. Todo error debe ser manejado, transformado a un error de dominio o propagado con contexto.
* **Errores explícitos:** Crear clases o tipos de error personalizados que distingan entre errores de negocio/validación (ej. `InsufficientFundsError`) y fallos técnicos/infraestructura (ej. `DatabaseConnectionError`).
* **Logging estructurado:**
  * Usar niveles adecuados (`DEBUG`, `INFO`, `WARN`, `ERROR`).
  * Incluir contexto relevante (IDs de correlación, entidad afectada, acción intentada).
  * **NUNCA** registrar en logs contraseñas, tokens, claves API ni datos personales sensibles (PII).

---

## 5. Seguridad por Diseño

* **Gestión de Secretos:** Todo secreto, credencial o configuración dependiente del entorno debe leerse mediante variables de entorno, validadas al iniciar la aplicación (*fail-fast* si falta alguna crítica).
* **Validación de Entradas:** Validar y sanitizar **siempre** todos los datos provenientes del exterior (requests HTTP, inputs de usuario, webhooks, archivos) en la capa de `presentation` antes de pasarlos a `application`.
* **Principio de Mínimo Privilegio:** Las conexiones a bases de datos, buckets o APIs externas deben operar con los permisos mínimos indispensables.
* **Prevención de vulnerabilidades comunes:** Utilizar siempre consultas parametrizadas / ORMs seguros (evitar concatenación de strings en SQL), escapar salidas en interfaces web (XSS) y mantener dependencias auditadas.

---

## 6. Estrategia de Testing

* **Pirámide de Pruebas:**
  1. **Unitarias (Base, ~70%):** Rápidas, deterministas y sin red ni disco. Cubren toda la lógica de `domain/` y `application/` usando *mocks* o *stubs* para las interfaces de infraestructura.
  2. **Integración (~20%):** Verifican que `infrastructure/` interactúe correctamente con bases de datos, colas de mensajes o servicios externos.
  3. **End-to-End / E2E (~10%):** Cubren únicamente los flujos críticos del negocio de punta a punta.
* **Patrón AAA:** Estructurar cada test claramente en **Arrange** (preparar datos y estado), **Act** (ejecutar la acción) y **Assert** (verificar el resultado).
* **Tests como documentación:** Los nombres de los tests deben describir el comportamiento esperado (ej. `should_throw_error_when_order_total_is_negative`).

---

## 7. Control de Versiones (Git) y Flujo de Trabajo

* **Commits Atómicos:** Cada commit debe representar un cambio lógico completo y dejar el proyecto en un estado funcional y que pase los tests.
* **Conventional Commits:** Usar mensajes claros y estandarizados:
  * `feat:` Nueva funcionalidad.
  * `fix:` Corrección de un bug.
  * `refactor:` Cambio interno de código sin alterar comportamiento externo.
  * `test:` Creación o ajuste de pruebas.
  * `docs:` Cambios en documentación.
  * `chore:` Tareas de mantenimiento, dependencias o configuración.
* **Rama `main` protegida:** `main` siempre debe ser desplegable. Todo trabajo se realiza en ramas descriptivas (`feat/user-auth`, `fix/payment-timeout`).

---

## 8. Instrucciones Operativas para la IA

Cuando generes o modifiques código en este proyecto, debes seguir este flujo de trabajo obligatorio:

1. **Analizar antes de escribir:** Verifica en qué capa (`domain`, `application`, `infrastructure`, `presentation`) debe vivir cada pieza nueva antes de crear archivos.
2. **Adaptación pragmática:** Si el proyecto es un script pequeño o MVP inicial, aplica los principios de limpieza, separación lógica y manejo de errores sin crear carpetas vacías innecesarias; escala hacia la estructura completa a medida que crezca la complejidad.
3. **Código completo y funcional:** No dejes lógica crítica incompleta con comentarios tipo `// TODO: implementar lógica aquí` salvo que se solicite explícitamente un esqueleto.
4. **Explicar decisiones no evidentes:** Si introduces un patrón de diseño específico o una solución compleja, explica brevemente el **porqué** técnico de esa elección.
5. **Actualizar documentación y entorno:** Si agregas una nueva variable de entorno o dependencia relevante, actualiza simultáneamente `.env.example` y las instrucciones en `README.md`.