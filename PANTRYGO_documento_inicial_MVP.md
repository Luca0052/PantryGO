# PANTRYGO

## Documento de visión, producto y desarrollo --- MVP v1.0

**Estado:** Documento inicial para comenzar el proyecto\
**Producto:** Aplicación móvil para administrar alimentos del hogar\
**Mercado inicial propuesto:** Argentina\
**Plataformas iniciales:** Android primero; arquitectura preparada para
iOS\
**Modelo:** Freemium\
**Principio de producto:** Que administrar los alimentos de una casa
requiera el menor esfuerzo posible.

------------------------------------------------------------------------

# 1. Resumen ejecutivo

PANTRYGO es una aplicación móvil que ayuda a las personas y hogares a
saber qué alimentos tienen, qué conviene consumir primero y qué
necesitan comprar.

La propuesta central es reducir el trabajo manual de mantener un
inventario doméstico actualizado. El usuario puede agregar alimentos
manualmente o fotografiar un ticket de compra. El sistema extrae los
productos, solicita confirmación cuando hay dudas y actualiza el
inventario del hogar.

A partir de ese inventario, PANTRYGO permite:

-   Consultar los alimentos disponibles.
-   Organizarlos por ubicación: heladera, freezer y alacena.
-   Registrar cantidades y fechas relevantes.
-   Marcar alimentos como consumidos o eliminarlos del inventario.
-   Mantener una lista de compras.
-   Identificar alimentos que conviene utilizar pronto.
-   En una segunda etapa, sugerir comidas según los ingredientes
    disponibles.

**Promesa del producto:** "Sabé qué tenés, qué usar primero y qué
comprar, sin tener que llevar las cuentas manualmente".

## 1.1 Qué no es PANTRYGO

En su primera versión, PANTRYGO no será:

-   Una red social de recetas.
-   Una tienda de alimentos.
-   Un comparador de precios.
-   Un sistema de delivery.
-   Un software de nutrición o de dietas.
-   Una aplicación que prometa conocer con exactitud la fecha de
    vencimiento de cada alimento.

El MVP debe resolver un problema principal antes de sumar otros.

------------------------------------------------------------------------

# 2. Problema y oportunidad

## 2.1 Problema

En muchos hogares, la información sobre los alimentos disponibles está
desorganizada. Las personas suelen:

-   Olvidar qué productos tienen guardados.
-   Comprar productos que ya poseen.
-   No recordar cuándo compraron determinados alimentos.
-   Descubrir tarde que un alimento estaba próximo a vencer.
-   No saber qué cocinar con lo que hay disponible.
-   Mantener listas de compras en papel, chats o notas separadas.

El problema no es solamente almacenar alimentos: es recordar y
administrar la información sobre ellos.

## 2.2 Usuario objetivo inicial

El primer público no debe ser "todo el mundo". Para validar el producto,
conviene enfocarse en:

**Público inicial:** - Personas que hacen compras para su hogar. -
Parejas o familias que comparten alimentos. - Personas que cocinan
varias veces por semana. - Personas que quieren reducir compras
duplicadas y desperdicio.

**Mercado de prueba:** hogares de Argentina, comenzando por una
comunidad pequeña y accesible. La aplicación debe diseñarse para
internacionalizarse después, sin asumir que los tickets, monedas,
unidades o catálogos son iguales en todos los países.

## 2.3 Necesidad principal

El usuario debería poder responder rápidamente estas tres preguntas:

1.  ¿Qué alimentos tengo?
2.  ¿Qué debería consumir primero?
3.  ¿Qué necesito comprar?

Toda funcionalidad del MVP debe ayudar a responder al menos una de
ellas.

------------------------------------------------------------------------

# 3. Propuesta de valor

PANTRYGO busca diferenciarse por la facilidad de uso, no por acumular
funciones.

## 3.1 Propuesta principal

**"Tu cocina organizada sin tener que organizarla manualmente".**

## 3.2 Pilares del producto

1.  **Entrada rápida de datos:** agregar alimentos manualmente o a
    partir de un ticket.
2.  **Inventario claro:** ver qué hay y dónde está.
3.  **Información confiable:** no guardar silenciosamente datos dudosos
    extraídos por IA.
4.  **Acciones simples:** consumir, editar, mover o agregar a la lista
    de compras.
5.  **Utilidad inmediata:** el usuario obtiene valor incluso antes de
    usar recetas o funciones avanzadas.

## 3.3 Métrica principal de valor

Medir cuántos hogares mantienen un inventario útil y realizan acciones
sobre él semanalmente.

Una definición inicial de "hogar activo" podría ser: un hogar que
consulta el inventario y registra al menos una incorporación, consumo,
edición o compra durante una semana. Esta definición debe revisarse con
datos reales.

------------------------------------------------------------------------

# 4. Alcance del producto

## 4.1 MVP: funcionalidades imprescindibles

### Cuenta y hogar

-   Registro e inicio de sesión.
-   Crear un hogar.
-   Un usuario puede comenzar con un hogar propio.
-   Preparar el modelo de datos para permitir varios miembros por hogar,
    aunque la invitación de miembros puede quedar para una etapa
    posterior.

### Inventario

-   Agregar un alimento manualmente.
-   Editar nombre, cantidad, unidad y ubicación.
-   Ver alimentos agrupados por ubicación o categoría.
-   Buscar alimentos.
-   Marcar un alimento como consumido.
-   Eliminar un alimento.
-   Registrar fecha de compra opcional.
-   Registrar fecha de vencimiento opcional, introducida o confirmada
    por el usuario.

### Tickets

-   Tomar una fotografía o seleccionar una imagen.
-   Subirla de forma segura.
-   Enviar la imagen al backend para procesarla.
-   Extraer líneas de productos mediante OCR y/o un modelo de IA.
-   Mostrar una pantalla de revisión.
-   Permitir corregir, descartar o confirmar los productos detectados.
-   Agregar al inventario únicamente después de la confirmación del
    usuario.
-   Mostrar errores y permitir reintentar.

### Lista de compras

-   Crear una lista básica por hogar.
-   Agregar artículos manualmente.
-   Editar cantidad o nombre.
-   Marcar artículos como comprados.
-   Al marcar como comprado, ofrecer agregarlos al inventario. No
    hacerlo automáticamente sin confirmación en el MVP.

### Calidad y seguridad

-   Validar datos en el servidor.
-   Restringir cada hogar a sus miembros.
-   Manejar estados de procesamiento de tickets.
-   Evitar duplicar productos si el usuario reintenta una operación.
-   Permitir borrar tickets e imágenes asociados.
-   No exponer claves privadas de servicios en la aplicación móvil.

## 4.2 Funciones para después del MVP

-   Invitaciones y colaboración en tiempo real entre miembros del hogar.
-   Sugerencias de recetas personalizadas.
-   Notificaciones de alimentos próximos a vencer.
-   Lectura de códigos de barras.
-   Catálogo amplio de productos y marcas.
-   Historial de consumo.
-   Estadísticas de ahorro y desperdicio.
-   Integración con supermercados.
-   Comparación de precios.
-   Importación automática de compras desde comercios.
-   Asistente conversacional.
-   Widgets de pantalla de inicio.
-   Versión web.
-   Integraciones con asistentes de voz.

## 4.3 Funciones que no conviene desarrollar al principio

-   Red social.
-   Publicación y seguimiento de recetas de otros usuarios.
-   Planificador nutricional.
-   Recomendaciones médicas o dietéticas.
-   Marketplace.
-   Sistema de puntos complejo.
-   Integraciones con muchos supermercados.
-   Microservicios y arquitectura distribuida.

------------------------------------------------------------------------

# 5. Flujos principales de usuario

## 5.1 Primer inicio

1.  El usuario abre PANTRYGO.
2.  Ve una explicación breve del beneficio.
3.  Crea una cuenta o inicia sesión.
4.  Crea su hogar.
5.  Elige cómo comenzar: agregar un alimento o cargar un ticket.
6.  Llega a la pantalla de inicio con una acción clara.

Evitar un onboarding largo. No pedir información que no sea necesaria
para utilizar el producto.

## 5.2 Agregar un alimento manualmente

1.  El usuario toca "Agregar alimento".
2.  Escribe el nombre.
3.  Ingresa cantidad y unidad.
4.  Elige ubicación: heladera, freezer o alacena.
5.  Opcionalmente agrega fecha de compra y vencimiento.
6.  Guarda.
7.  El alimento aparece en el inventario.

## 5.3 Procesar un ticket

1.  El usuario toca "Escanear ticket".
2.  Toma una foto o selecciona una imagen.
3.  La aplicación muestra que el ticket está procesándose.
4.  El backend guarda la imagen y ejecuta extracción de texto.
5.  Un servicio de interpretación convierte el texto en productos
    estructurados.
6.  El backend valida el resultado.
7.  La aplicación muestra los productos detectados para revisión.
8.  El usuario corrige, elimina o confirma líneas.
9.  Solo los productos confirmados se incorporan al inventario.
10. Se muestra un resumen de la operación.

**Regla fundamental:** un ticket no equivale automáticamente a alimentos
disponibles. Puede incluir artículos no alimentarios, cantidades
ambiguas, descuentos o productos que no se guardan en casa. La
confirmación es obligatoria.

## 5.4 Consumir o quitar un alimento

1.  El usuario abre el inventario.
2.  Selecciona un alimento.
3.  Toca "Consumido", "Editar" o "Eliminar".
4.  Si se consume parcialmente, puede ajustar la cantidad.
5.  El inventario se actualiza.

## 5.5 Lista de compras

1.  El usuario abre "Compras".
2.  Agrega un artículo.
3.  Puede indicar cantidad.
4.  Al comprarlo, lo marca como completado.
5.  Opcionalmente lo incorpora al inventario.

------------------------------------------------------------------------

# 6. Diseño de interfaz y experiencia de usuario

## 6.1 Navegación principal

Usar una barra inferior con cuatro secciones:

1.  **Inicio**
2.  **Mi cocina**
3.  **Compras**
4.  **Cuenta**

El botón de escaneo de ticket debe ser una acción destacada desde Inicio
y, si resulta conveniente, también desde Mi cocina.

## 6.2 Pantalla Inicio

Elementos: - Saludo breve. - Resumen de cantidad de alimentos
registrados. - Sección "Conviene usar pronto", basada únicamente en
fechas confirmadas o reglas explícitas. - Acceso rápido a "Escanear
ticket". - Acceso a "Agregar alimento". - Vista resumida de la lista de
compras.

No llenar la pantalla de gráficos ni estadísticas en la primera versión.

## 6.3 Pantalla Mi cocina

-   Selector de ubicación: Todo, Heladera, Freezer, Alacena.
-   Buscador.
-   Filtros básicos.
-   Tarjetas de alimentos con nombre, cantidad y ubicación.
-   Indicador de fecha cuando exista una fecha confirmada.
-   Acciones para editar y marcar como consumido.

## 6.4 Pantalla de revisión de ticket

Debe ser una de las pantallas más cuidadas del producto.

Por cada línea detectada: - Nombre del producto. - Cantidad/unidad si se
pudo identificar. - Precio opcional, si se extrae correctamente. -
Indicador de confianza o advertencia interna. - Acción para editar o
eliminar.

Acciones generales: - "Agregar seleccionados". - "Descartar ticket". -
"Volver a intentar".

No mostrar una precisión falsa. Si el sistema no entiende una línea,
debe señalarla como pendiente de revisión.

## 6.5 Estilo visual

Dirección recomendada: - Interfaz limpia y ligera. - Fondo claro. -
Verde como color de acento, sin depender únicamente del color para
comunicar estados. - Tipografía legible. - Botones grandes y claros. -
Iconografía sencilla. - Pocas pantallas y pocas decisiones por pantalla.

Prioridades de accesibilidad: - Contraste suficiente. - Tamaños de texto
cómodos. - Etiquetas accesibles. - Estados de error comprensibles. - No
comunicar vencimiento o urgencia solamente mediante colores.

------------------------------------------------------------------------

# 7. Reglas de negocio

Estas reglas deben implementarse desde el comienzo para evitar datos
engañosos.

## 7.1 Fechas de vencimiento

-   No inferir una fecha exacta de vencimiento a partir de la fecha de
    compra.
-   No asumir que todos los productos de una categoría duran lo mismo.
-   Si el ticket no incluye vencimiento, dejar el campo vacío.
-   Permitir que el usuario ingrese o corrija la fecha.
-   Las recomendaciones de "usar pronto" deben basarse en fechas
    conocidas y reglas transparentes.

## 7.2 Cantidades

-   Guardar cantidad y unidad por separado.
-   No asumir que "1" significa siempre una unidad idéntica.
-   Permitir unidades comunes: unidad, kg, g, L, ml y paquete.
-   Evitar conversiones automáticas dudosas.

## 7.3 Productos detectados

-   El OCR extrae texto; la interpretación organiza ese texto.
-   La IA puede equivocarse.
-   Nunca incorporar automáticamente resultados inciertos.
-   Mantener el texto original del ticket para facilitar la revisión,
    sujeto a una política de retención limitada.

## 7.4 Inventario

-   Cada registro pertenece a un hogar.
-   Los cambios deben quedar asociados a la cuenta que los realizó
    cuando sea posible.
-   Las operaciones repetidas deben ser idempotentes cuando corresponda.
-   No borrar cantidades o movimientos sin una acción clara del usuario.

------------------------------------------------------------------------

# 8. Arquitectura técnica propuesta

## 8.1 Stack inicial

  -----------------------------------------------------------------------
  Capa                    Tecnología              Uso
  ----------------------- ----------------------- -----------------------
  App móvil               React Native con Expo   Aplicación Android/iOS

  Lenguaje                TypeScript              Código de aplicación y
                                                  tipos compartidos

  Navegación              Expo Router             Navegación entre
                                                  pantallas

  Backend                 Supabase                Servicios backend
                                                  administrados

  Base de datos           PostgreSQL              Usuarios, hogares,
                                                  inventario y compras

  Autenticación           Supabase Auth           Registro y sesiones

  Archivos                Supabase Storage        Fotografías de tickets

  Procesamiento           Supabase Edge Functions Procesamiento seguro
                          o backend pequeño       

  OCR/IA                  Proveedor               Extracción y
                          intercambiable          estructuración de
                                                  tickets

  Diseño                  Figma                   Prototipos y sistema
                                                  visual

  Versionado              Git y GitHub            Control de versiones

  Pruebas                 Jest / React Native     Pruebas de lógica e
                          Testing Library         interfaz
  -----------------------------------------------------------------------

Elegir un proveedor de OCR/IA después de probar varios tickets reales.
Mantener la integración detrás de una interfaz propia para poder cambiar
de proveedor.

## 8.2 Arquitectura lógica

``` text
┌──────────────────────────────┐
│       App React Native       │
│                              │
│ Inicio / Inventario / Compras│
│ Escaneo / Revisión de ticket │
└──────────────┬───────────────┘
               │ HTTPS
               ▼
┌──────────────────────────────┐
│       Backend seguro         │
│                              │
│ Validación de usuario        │
│ Reglas de negocio             │
│ Procesamiento de tickets     │
│ Control de permisos          │
└───────┬──────────────┬───────┘
        │              │
        ▼              ▼
┌──────────────┐  ┌────────────────┐
│ PostgreSQL   │  │ Storage        │
│              │  │ Fotos tickets  │
│ Hogares      │  └────────────────┘
│ Inventario   │
│ Compras      │
│ Tickets      │
└──────────────┘
        │
        ▼
┌──────────────────────────────┐
│ Servicio OCR / IA            │
│                              │
│ Texto del ticket             │
│ Productos estructurados      │
│ Resultado validable          │
└──────────────────────────────┘
```

## 8.3 Principios de arquitectura

-   Empezar con un monolito modular, no microservicios.
-   Mantener la lógica de negocio en el backend cuando afecte permisos o
    consistencia.
-   Mantener las claves de proveedores externos fuera de la app.
-   Usar políticas de Row Level Security (RLS) en las tablas expuestas
    por Supabase.
-   Separar el procesamiento de tickets del flujo normal de inventario.
-   Guardar estados de procesamiento y errores.
-   Registrar eventos técnicos sin almacenar datos personales
    innecesarios.
-   Diseñar para poder cambiar el proveedor de OCR/IA.

------------------------------------------------------------------------

# 9. Modelo de datos inicial

El siguiente esquema es conceptual. Antes de implementarlo, definir
tipos, índices, restricciones y políticas RLS.

## 9.1 users / profiles

Supabase Auth administra la identidad. Una tabla `profiles` puede
almacenar datos públicos mínimos.

Campos sugeridos: - `id` UUID, referencia a `auth.users`. -
`display_name` nullable. - `created_at` timestamp.

## 9.2 households

-   `id` UUID.
-   `name` text.
-   `created_by` UUID.
-   `created_at` timestamp.
-   `updated_at` timestamp.

## 9.3 household_members

-   `id` UUID.
-   `household_id` UUID.
-   `user_id` UUID.
-   `role` text: owner, member.
-   `created_at` timestamp.

Restricción única: `(household_id, user_id)`.

## 9.4 products

Catálogo normalizado opcional. No obligar a que todo alimento exista en
un catálogo global.

-   `id` UUID.
-   `name` text.
-   `normalized_name` text.
-   `category` text nullable.
-   `barcode` text nullable.
-   `created_at` timestamp.

## 9.5 inventory_items

Cada fila representa una existencia de un producto dentro de un hogar.

-   `id` UUID.
-   `household_id` UUID.
-   `product_id` UUID nullable.
-   `name` text.
-   `quantity` numeric nullable.
-   `unit` text nullable.
-   `location` text: fridge, freezer, pantry, other.
-   `purchased_at` date nullable.
-   `expiration_date` date nullable.
-   `notes` text nullable.
-   `status` text: active, consumed, removed.
-   `created_by` UUID nullable.
-   `created_at` timestamp.
-   `updated_at` timestamp.

Guardar el nombre en el registro de inventario permite conservar el
texto que el usuario confirmó aunque el catálogo cambie.

## 9.6 shopping_lists

-   `id` UUID.
-   `household_id` UUID.
-   `name` text.
-   `created_at` timestamp.
-   `updated_at` timestamp.

## 9.7 shopping_items

-   `id` UUID.
-   `shopping_list_id` UUID.
-   `name` text.
-   `quantity` numeric nullable.
-   `unit` text nullable.
-   `is_completed` boolean.
-   `created_by` UUID nullable.
-   `created_at` timestamp.
-   `updated_at` timestamp.

## 9.8 receipts

-   `id` UUID.
-   `household_id` UUID.
-   `uploaded_by` UUID.
-   `storage_path` text.
-   `status` text: uploaded, processing, needs_review, confirmed,
    failed, discarded.
-   `raw_text` text nullable.
-   `error_message` text nullable.
-   `created_at` timestamp.
-   `updated_at` timestamp.

## 9.9 receipt_items

-   `id` UUID.
-   `receipt_id` UUID.
-   `raw_line` text.
-   `detected_name` text nullable.
-   `quantity` numeric nullable.
-   `unit` text nullable.
-   `price` numeric nullable.
-   `confidence` numeric nullable.
-   `is_selected` boolean.
-   `confirmed_name` text nullable.
-   `confirmed_quantity` numeric nullable.
-   `confirmed_unit` text nullable.
-   `created_at` timestamp.

No usar `confidence` como garantía matemática de exactitud. Es una señal
técnica para ayudar a priorizar revisión.

## 9.10 Índices y restricciones recomendados

-   Índice en `inventory_items(household_id, status)`.
-   Índice en `inventory_items(household_id, location)`.
-   Índice en `shopping_items(shopping_list_id, is_completed)`.
-   Índice en `receipts(household_id, created_at)`.
-   Índice en `household_members(user_id)`.
-   Restricciones `CHECK` para cantidades no negativas cuando aplique.
-   Claves foráneas con reglas de borrado explícitas.
-   Unidades y estados validados en backend o mediante
    tipos/restricciones controladas.

------------------------------------------------------------------------

# 10. Seguridad, privacidad y manejo de datos

Los tickets pueden revelar hábitos de compra, ubicaciones, horarios y
otra información personal. Tratar las imágenes como datos privados.

Requisitos: - Buckets privados para tickets. - URLs firmadas con
vencimiento para acceder a imágenes. - RLS para que cada miembro acceda
solamente a los hogares a los que pertenece. - Validar pertenencia al
hogar en cada operación. - No incluir claves secretas en el cliente
móvil. - Limitar tamaño y tipo de archivo. - Eliminar metadatos EXIF
cuando no sean necesarios. - Definir cuánto tiempo se conservan los
tickets originales. - Permitir borrar tickets y datos del hogar conforme
a la política del producto. - No utilizar imágenes de tickets para
entrenar modelos sin consentimiento explícito y una política clara. -
Revisar las condiciones de privacidad del proveedor de OCR/IA. - No
enviar más datos al proveedor externo de los necesarios.

Antes de lanzar públicamente, preparar una política de privacidad y
términos adecuados al país de operación.

------------------------------------------------------------------------

# 11. Procesamiento de tickets: diseño detallado

## 11.1 Pipeline

1.  La app toma o selecciona una imagen.
2.  El backend verifica usuario, hogar, formato y tamaño.
3.  Se guarda la imagen en Storage privado.
4.  Se crea un registro `receipts` con estado `uploaded`.
5.  El backend cambia el estado a `processing`.
6.  OCR extrae el texto.
7.  El servicio de interpretación estructura las líneas.
8.  Se validan los campos y tipos.
9.  Se guardan resultados en `receipt_items`.
10. El ticket pasa a `needs_review`.
11. El usuario revisa y confirma.
12. El backend crea los registros de inventario seleccionados.
13. El ticket pasa a `confirmed`.

## 11.2 Formato de salida estructurada

El servicio de interpretación debería devolver un objeto equivalente a:

``` json
{
  "merchant": "Nombre del comercio",
  "purchase_date": "2026-12-10",
  "items": [
    {
      "raw_line": "LECHE ENTERA 1L",
      "name": "Leche entera",
      "quantity": 1,
      "unit": "unidad",
      "price": 1500.00,
      "confidence": 0.91
    }
  ]
}
```

Este JSON es un ejemplo de contrato, no una promesa de que todos los
tickets tendrán esos datos.

Validar el JSON con un esquema en backend. Rechazar campos inesperados y
normalizar fechas, números y unidades.

## 11.3 Casos difíciles

-   Ticket borroso.
-   Texto girado.
-   Productos abreviados.
-   Descuentos y promociones.
-   Productos por peso.
-   Dos unidades en una misma línea.
-   Artículos no alimentarios.
-   Ticket con varias páginas.
-   Fecha ilegible.
-   Producto que no se puede clasificar.

Comportamiento correcto: marcar la línea como dudosa y permitir
corrección manual.

## 11.4 Métricas del pipeline

-   Porcentaje de tickets procesados correctamente.
-   Porcentaje de líneas que requieren edición.
-   Tiempo promedio de procesamiento.
-   Costo promedio por ticket.
-   Porcentaje de usuarios que confirman el resultado.
-   Errores por comercio o formato de ticket.

------------------------------------------------------------------------

# 12. Inteligencia artificial: uso responsable y acotado

La IA debe resolver tareas específicas:

1.  Interpretar líneas de tickets.
2.  Normalizar nombres de productos.
3.  Clasificar productos en categorías.
4.  En una etapa posterior, sugerir recetas a partir del inventario.

No usar IA para: - Inventar fechas de vencimiento. - Asegurar que un
alimento sigue siendo seguro. - Dar consejos médicos o nutricionales
personalizados. - Modificar inventarios sin confirmación. - Inventar
ingredientes que el usuario no tiene.

Para recetas, presentar ingredientes faltantes y permitir que el usuario
descarte sugerencias. Las recetas deben ser razonables y no presentarse
como recomendaciones médicas.

------------------------------------------------------------------------

# 13. Monetización

## 13.1 Modelo recomendado: Freemium

El producto básico debe ser útil sin pagar. Cobrar por funciones
avanzadas que generen valor recurrente.

### Plan gratuito

-   Inventario básico.
-   Alta manual de alimentos.
-   Lista de compras.
-   Una experiencia simple para comenzar.
-   Límite razonable de procesamiento automático, si el costo lo exige.

### Plan Plus

Posibles funciones: - Mayor cantidad de tickets procesados. - Inventario
compartido con varios miembros. - Recordatorios avanzados. - Historial y
estadísticas. - Sugerencias de recetas personalizadas.

No fijar límites o precios definitivos antes de conocer el costo real
por usuario y la disposición a pagar.

## 13.2 Hipótesis de precio

Se puede probar, como hipótesis inicial: - Mensual: USD 2,99. - Anual:
USD 24,99.

Estos valores no están validados. En Argentina, evaluar moneda local,
impuestos, comisiones de tiendas, inflación y poder adquisitivo.

## 13.3 Ejemplo de ingresos

Si 100.000 usuarios activos generan una conversión paga del 5% a USD
2,99 mensuales:

-   5.000 suscriptores.
-   USD 14.950 de ingresos brutos mensuales.

No es una proyección garantizada. No incluye costos de adquisición,
infraestructura, procesamiento de IA, comisiones, impuestos, soporte ni
devoluciones.

------------------------------------------------------------------------

# 14. Validación de mercado antes de desarrollar

No empezar construyendo todas las pantallas. Primero validar que el
problema sea frecuente y que la solución propuesta resulte cómoda.

## 14.1 Entrevistas

Hablar con al menos 10 a 15 hogares. Preguntar sobre comportamientos
reales, no solamente si "les gusta la idea".

Preguntas: - ¿Cómo organizan actualmente los alimentos? - ¿Cómo deciden
qué comprar? - ¿Alguna vez compraron algo que ya tenían? - ¿Cómo
recuerdan qué alimentos deben usar primero? - ¿Qué hacen con los tickets
de compra? - ¿Qué parte de administrar la cocina les resulta más
molesta? - ¿Qué aplicación o método utilizan hoy? - ¿Qué tendría que
hacer PANTRYGO para que la usaran semanalmente?

No inducir respuestas ni vender la idea durante la entrevista.

## 14.2 Prototipo

Diseñar en Figma: - Inicio. - Inventario. - Formulario de alta manual. -
Escaneo de ticket. - Revisión de productos. - Lista de compras.

Probar el prototipo con 5 a 10 personas y observar dónde se traban.

## 14.3 Prueba manual antes de automatizar

Una opción útil es simular el procesamiento de tickets manualmente
durante una prueba pequeña, con consentimiento de los participantes.
Esto permite medir si el flujo aporta valor antes de invertir en una
integración de IA.

## 14.4 Criterios para continuar

Continuar si: - Los entrevistados reconocen el problema a partir de
experiencias reales. - Pueden completar las tareas principales sin
ayuda. - Incorporan alimentos más de una vez. - Consultan el inventario
para tomar decisiones. - La carga de datos no se percibe como una
molestia excesiva.

Revisar o cambiar el enfoque si: - La mayoría prefiere seguir usando
notas o memoria. - No quieren fotografiar tickets. - El inventario queda
desactualizado rápidamente. - El producto exige más esfuerzo del que
ahorra.

------------------------------------------------------------------------

# 15. Métricas del producto

## 15.1 Activación

Porcentaje de nuevos hogares que agregan su primer alimento y completan
una acción útil durante el primer día.

## 15.2 Retención

-   Retención al día 1, 7 y 30.
-   Hogares activos semanalmente.
-   Usuarios que vuelven a consultar el inventario.

## 15.3 Uso

-   Alimentos agregados por hogar.
-   Tickets procesados por hogar.
-   Porcentaje de tickets confirmados.
-   Acciones de consumo registradas.
-   Artículos agregados y completados en listas de compras.

## 15.4 Calidad

-   Errores de extracción por línea.
-   Porcentaje de correcciones manuales.
-   Tiempo de procesamiento.
-   Fallos de carga.
-   Duplicados creados.

## 15.5 Negocio

-   Conversión de gratuito a pago.
-   Cancelación de suscripciones.
-   Ingreso promedio por usuario.
-   Costo de IA por hogar activo.
-   Costo de adquisición de usuarios.

La métrica principal debe reflejar valor real para el hogar, no
solamente descargas.

------------------------------------------------------------------------

# 16. Plan de desarrollo por etapas

La duración depende de la experiencia del desarrollador y del tiempo
disponible. Las estimaciones siguientes son orientativas.

## Etapa 0 --- Validación y diseño

**Objetivo:** confirmar el problema y definir el flujo.

Tareas: - Investigar competidores. - Entrevistar hogares. - Definir
alcance del MVP. - Crear prototipo en Figma. - Probar navegación con
usuarios.

Entregable: prototipo validado y lista priorizada de requisitos.

## Etapa 1 --- Base del proyecto

**Objetivo:** tener una app que funcione y usuarios autenticados.

Tareas: - Crear repositorio Git. - Inicializar Expo y TypeScript. -
Configurar Expo Router. - Crear proyecto Supabase. - Configurar
variables de entorno. - Implementar autenticación. - Crear hogares y
membresías. - Configurar RLS.

Entregable: usuario puede registrarse, iniciar sesión y crear un hogar.

## Etapa 2 --- Inventario

**Objetivo:** administrar alimentos manualmente.

Tareas: - Crear tablas y tipos. - Pantalla Mi cocina. - Alta manual. -
Edición. - Cambio de ubicación. - Marcar como consumido. - Eliminar. -
Búsqueda y filtros.

Entregable: inventario funcional sin IA.

## Etapa 3 --- Lista de compras

**Objetivo:** resolver la compra cotidiana.

Tareas: - Crear listas. - Agregar y editar artículos. - Marcar como
completados. - Ofrecer incorporación al inventario. - Probar permisos
por hogar.

Entregable: lista de compras funcional.

## Etapa 4 --- Tickets

**Objetivo:** reducir el trabajo de carga.

Tareas: - Captura y selección de imagen. - Subida segura. - Estados de
procesamiento. - Integración OCR. - Interpretación estructurada. -
Validación de salida. - Pantalla de revisión. - Confirmación e
incorporación al inventario. - Manejo de errores y reintentos.

Entregable: flujo de ticket de punta a punta.

## Etapa 5 --- Pulido y piloto

**Objetivo:** comprobar uso real.

Tareas: - Pruebas en dispositivos Android. - Corregir errores. - Mejorar
rendimiento. - Medir costos. - Probar con hogares reales. - Revisar
permisos y privacidad. - Analizar retención.

Entregable: MVP piloto.

## Etapa 6 --- Mejoras posteriores

Solo después de validar: - Hogares compartidos. - Notificaciones. -
Recetas. - Código de barras. - Estadísticas. - Suscripciones.

------------------------------------------------------------------------

# 17. Estructura sugerida del repositorio

Una estructura inicial posible:

``` text
pantrygo/
├── app/
│   ├── (auth)/
│   │   ├── login.tsx
│   │   └── register.tsx
│   ├── (tabs)/
│   │   ├── index.tsx
│   │   ├── kitchen.tsx
│   │   ├── shopping.tsx
│   │   └── account.tsx
│   ├── inventory/
│   │   ├── add.tsx
│   │   └── [id].tsx
│   └── receipt/
│       ├── capture.tsx
│       └── review/[id].tsx
├── components/
│   ├── ui/
│   ├── inventory/
│   └── shopping/
├── features/
│   ├── auth/
│   ├── households/
│   ├── inventory/
│   ├── shopping/
│   └── receipts/
├── lib/
│   ├── supabase.ts
│   ├── validation/
│   └── utils/
├── types/
├── assets/
├── docs/
├── supabase/
│   ├── migrations/
│   └── functions/
├── tests/
├── app.json
├── package.json
└── README.md
```

No es necesario crear todas las carpetas el primer día. La estructura
puede crecer junto con el producto.

------------------------------------------------------------------------

# 18. Pruebas necesarias

## Pruebas funcionales

-   Crear cuenta e iniciar sesión.
-   Crear hogar.
-   Agregar alimento.
-   Editar cantidad.
-   Cambiar ubicación.
-   Marcar como consumido.
-   Crear lista de compras.
-   Procesar ticket.
-   Corregir productos detectados.
-   Confirmar ticket.

## Pruebas de permisos

-   Un usuario no puede leer el inventario de un hogar ajeno.
-   Un usuario no puede modificar una lista de otro hogar.
-   Un usuario no puede descargar tickets privados de otro hogar.
-   Un usuario eliminado del hogar pierde acceso.
-   Las funciones backend verifican identidad y pertenencia.

## Pruebas de errores

-   Sin conexión.
-   Imagen demasiado grande.
-   Formato de imagen no soportado.
-   Ticket ilegible.
-   OCR sin resultados.
-   Respuesta de IA inválida.
-   Tiempo de espera agotado.
-   Reintento duplicado.

------------------------------------------------------------------------

# 19. Riesgos y mitigaciones

  -----------------------------------------------------------------------
  Riesgo                  Impacto                 Mitigación
  ----------------------- ----------------------- -----------------------
  Registrar alimentos     Abandono                Escaneo de ticket y
  requiere demasiado                              alta rápida
  esfuerzo                                        

  OCR interpreta mal      Inventario incorrecto   Revisión obligatoria
  productos                                       

  Tickets varían por      Cobertura limitada      Piloto con comercios
  comercio                                        concretos

  Fechas de vencimiento   Alertas engañosas       No inferir fechas;
  desconocidas                                    pedir confirmación

  Costos de IA elevados   Márgenes bajos          Medir costo por ticket
                                                  y optimizar

  Competidores            Diferenciación difícil  Enfocarse en
  establecidos                                    experiencia y mercado
                                                  inicial

  Datos personales en     Riesgo de privacidad    Storage privado,
  tickets                                         retención limitada y
                                                  borrado

  Usuarios no actualizan  Inventario obsoleto     Acciones rápidas y
  consumos                                        recordatorios
                                                  opcionales
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 20. Estrategia de lanzamiento: primeros 1.000 usuarios

## Primeros 50

-   Reclutar hogares conocidos y comunidades pequeñas.
-   Observar el uso, no solamente pedir opiniones.
-   Acompañar el primer registro.
-   Registrar problemas de comprensión y errores.

## De 50 a 200

-   Publicar videos cortos mostrando un caso real.
-   Mostrar el flujo de ticket a inventario.
-   Compartir aprendizajes y mejoras.
-   Pedir testimonios solo con autorización.

## De 200 a 500

-   Contactar comunidades de cocina, organización del hogar y ahorro.
-   Crear una página sencilla de presentación.
-   Habilitar invitaciones a miembros del hogar.
-   Medir qué canal trae usuarios que realmente vuelven.

## De 500 a 1.000

-   Mejorar onboarding.
-   Implementar referidos simples.
-   Publicar demostraciones del producto.
-   Probar una campaña pequeña solamente si la retención inicial es
    razonable.

No comprar descargas ni confundir instalaciones con usuarios activos.

------------------------------------------------------------------------

# 21. Internacionalización

Aunque el primer mercado sea Argentina, evitar decisiones que impidan
crecer.

Preparar: - Idiomas mediante archivos de traducción. - Moneda
configurable. - Unidades configurables. - Formatos regionales de fecha y
números. - Catálogos y reglas de tickets específicos por país. -
Proveedores de OCR intercambiables. - Configuración regional por hogar.

No intentar soportar todos los países desde el primer lanzamiento.
Primero lograr que el producto funcione bien en un mercado concreto.

------------------------------------------------------------------------

# 22. Decisiones pendientes antes de programar

Estas decisiones deben cerrarse durante la validación:

1.  ¿Android será la primera plataforma de prueba?
2.  ¿El usuario podrá crear más de un hogar?
3.  ¿El MVP permitirá invitar miembros o se posterga?
4.  ¿Qué comercios y formatos de tickets se priorizarán?
5.  ¿Qué proveedor OCR se ajusta mejor a tickets reales?
6.  ¿Cuánto tiempo se conservarán las imágenes?
7.  ¿Qué límite gratuito de procesamiento puede sostener el costo?
8.  ¿Qué unidades y categorías se ofrecerán inicialmente?
9.  ¿Qué información se mostrará en Inicio?
10. ¿Qué señales demostrarán que el producto aporta valor?

No bloquear el inicio por decisiones que puedan posponerse. Resolver
primero las que afectan arquitectura, privacidad y flujo principal.

------------------------------------------------------------------------

# 23. Backlog inicial de tareas

Orden recomendado:

## Bloque A --- Preparación

-   [ ] Crear repositorio GitHub.
-   [ ] Crear proyecto Expo con TypeScript.
-   [ ] Configurar Expo Router.
-   [ ] Crear proyecto Supabase.
-   [ ] Configurar variables de entorno.
-   [ ] Definir tokens visuales básicos.
-   [ ] Crear prototipo de pantallas.

## Bloque B --- Autenticación y hogar

-   [ ] Registro.
-   [ ] Inicio de sesión.
-   [ ] Cierre de sesión.
-   [ ] Recuperación de cuenta.
-   [ ] Crear hogar.
-   [ ] Consultar hogar actual.
-   [ ] Crear membresía owner.
-   [ ] Configurar políticas RLS.

## Bloque C --- Inventario

-   [ ] Crear migración de inventario.
-   [ ] Listar alimentos.
-   [ ] Agregar alimento.
-   [ ] Editar alimento.
-   [ ] Cambiar ubicación.
-   [ ] Marcar como consumido.
-   [ ] Eliminar alimento.
-   [ ] Buscar y filtrar.

## Bloque D --- Compras

-   [ ] Crear lista.
-   [ ] Agregar artículo.
-   [ ] Editar artículo.
-   [ ] Marcar comprado.
-   [ ] Ofrecer agregar al inventario.

## Bloque E --- Tickets

-   [ ] Capturar imagen.
-   [ ] Validar archivo.
-   [ ] Subir a Storage privado.
-   [ ] Crear registro de ticket.
-   [ ] Ejecutar OCR.
-   [ ] Interpretar líneas.
-   [ ] Validar respuesta.
-   [ ] Mostrar revisión.
-   [ ] Confirmar productos.
-   [ ] Manejar fallos y reintentos.

## Bloque F --- Piloto

-   [ ] Pruebas automatizadas.
-   [ ] Pruebas en dispositivos.
-   [ ] Pruebas de permisos.
-   [ ] Medir costo por ticket.
-   [ ] Probar con hogares.
-   [ ] Corregir problemas de usabilidad.
-   [ ] Preparar política de privacidad.

------------------------------------------------------------------------

# 24. Definición de "MVP terminado"

El MVP está listo para una prueba piloto cuando:

-   Un usuario puede registrarse e iniciar sesión.
-   Puede crear un hogar.
-   Puede agregar, editar y consumir alimentos.
-   Puede organizar alimentos por ubicación.
-   Puede crear y utilizar una lista de compras.
-   Puede subir un ticket.
-   El sistema puede extraer productos de un ticket de prueba.
-   El usuario puede corregir y confirmar los productos.
-   Los productos confirmados aparecen en el inventario.
-   Los errores se muestran de forma comprensible.
-   Las políticas de acceso impiden consultar datos de otros hogares.
-   La aplicación funciona en los dispositivos objetivo.
-   Existe una forma de eliminar los datos del usuario y sus tickets.

No hace falta tener recetas, suscripciones, estadísticas o integraciones
con supermercados para considerar terminado el MVP.

------------------------------------------------------------------------

# 25. Recomendación final

La primera versión debe demostrar una sola cosa:

**¿Podemos hacer que un hogar mantenga una lista útil de sus alimentos
con mucho menos esfuerzo que utilizando notas, memoria o carga manual?**

Por eso, el orden correcto es:

1.  Validar el problema con hogares reales.
2.  Diseñar el flujo más simple.
3.  Construir inventario manual y lista de compras.
4.  Incorporar lectura de tickets con revisión.
5.  Medir si las personas vuelven a utilizarlo.
6.  Recién entonces sumar recetas, notificaciones y monetización.

No construir funciones por entusiasmo. Cada función nueva debe resolver
una fricción observada.

**La ventaja competitiva buscada no es tener más funciones. Es que
PANTRYGO sea la manera más fácil y confiable de saber qué hay en casa.**
