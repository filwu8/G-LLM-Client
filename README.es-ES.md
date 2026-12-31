# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

Versión actual del código: [V2.0.46](docs/releases/v2.0.46.md)

> Un banco de trabajo de IA de escritorio multiplataforma desarrollado por nosotros: usa tus propios modelos y claves de API, y resuelve conversaciones, comprensión de archivos, referencias de conocimiento, preguntas con capturas de pantalla y tareas de espacio de trabajo en un cliente local primero.

[Descargar el cliente](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## Por qué elegirlo

- **Consistente en las tres plataformas y totalmente propio**: la misma experiencia en Windows / macOS / Linux, con bandeja y chat rápido flotante en Windows; las builds de macOS están firmadas con Developer ID y notarizadas por Apple, sin ser un cliente ajeno con la piel cambiada.
- **Tus modelos y tus datos, bajo tu control**: traes tu propia clave de API; admite la pasarela G-LLM, proveedores compatibles con OpenAI y los protocolos nativos de Anthropic / Gemini. Conversaciones, asistentes, bases de conocimiento y memoria se guardan primero en tu equipo; no se recopilan chats, claves de API, archivos, capturas ni contenido de las bases de conocimiento.
- **Asistente primero, no solo chat**: crea o elige asistentes según el escenario; el asistente orquestador «Weiwo» reparte tareas complejas entre varios asistentes especializados que trabajan en paralelo.
- **Un agente de espacio de trabajo que actúa**: lee y modifica archivos, ejecuta scripts y toma el control de un navegador supervisado dentro de los directorios autorizados; Windows incluye un sandbox de escritura con aislamiento a nivel de sistema operativo, cada acción se aprueba una a una y las reglas de permiso recordadas se pueden consultar y revocar.

## Para quién es / para quién no

- **Apto para**: personas y equipos que quieren traer sus propios modelos, valoran los datos locales y la privacidad y buscan una experiencia de escritorio unificada en las tres plataformas; y empresas que necesiten marca blanca, OEM o despliegue privado (véase la [licencia comercial](./COMMERCIAL_LICENSE.md)).
- **No apto para**: quienes esperan cero configuración y un servicio de chat alojado de un solo proveedor — este proyecto requiere que aportes tu propio proveedor de modelos y clave de API.

## Licencia y versiones

Desde V1.1.0 se aplica [BUSL-1.1](./LICENSE): uso personal y uso empresarial interno gratuitos; la marca blanca, OEM, reventa, distribución por competidores y la prestación de servicios alojados o de gestión a terceros requieren una [licencia comercial](./COMMERCIAL_LICENSE.md). La fecha de conversión de cada versión se rige por el archivo `LICENSE` incluido con ella. La versión pública actual en Microsoft Store es la V2.0.45 (la V2.0.46 está en certificación), véase la [página de la Store](https://apps.microsoft.com/detail/9MVD547V4ZN9).

## Funciones principales

- Asistentes por función con modelos, Skills, herramientas y asistentes colaboradores configurables.
- Lectura, edición y creación de archivos dentro de carpetas autorizadas, con actividad visible.
- Modo de objetivos autónomos para planificar, usar herramientas, trabajar de forma continua y verificar resultados.
- Compatibilidad con API OpenAI-compatible en la nube, el equipo local y la red LAN.
- Búsqueda web, modelos de generación de imágenes, base de conocimiento, chat rápido y estadísticas locales.
- Conversaciones, ajustes y datos de trabajo almacenados localmente de forma predeterminada.

## Instalación

Obtén la versión para tu sistema en la [página de descargas](https://llm.gprophet.com/download) o en [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases).

## Documentación y licencia

Consulta el [README en chino](./README.md) o el [README en inglés](./README.en-US.md) para la documentación completa y actualizada. Desde V1.1.0 se aplica BUSL-1.1; la fecha de conversión se define en el archivo `LICENSE` de cada versión. V1.0.10 y versiones anteriores conservan AGPL-3.0-only según sus etiquetas.
