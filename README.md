# AI-SDLC Prompts — servidor MCP

[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/16968/badge)](https://www.bestpractices.dev/projects/16968)
[![CI](https://github.com/dleon55/ai-sdlc-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/dleon55/ai-sdlc-mcp/actions/workflows/ci.yml)
[![CodeQL](https://github.com/dleon55/ai-sdlc-mcp/actions/workflows/codeql.yml/badge.svg)](https://github.com/dleon55/ai-sdlc-mcp/actions/workflows/codeql.yml)
[![npm](https://img.shields.io/npm/v/ai-sdlc-prompts-mcp)](https://www.npmjs.com/package/ai-sdlc-prompts-mcp)

Expone la biblioteca de prompts [AI-SDLC Pro](https://prompts.lionsystems.com.mx/?utm_source=npm&utm_medium=readme&utm_campaign=mcp&utm_content=intro) (112 prompts, ES/EN) a agentes de IA (Claude Code, Claude Desktop, Cursor, etc.) vía [Model Context Protocol](https://modelcontextprotocol.io), transporte stdio.

Solo lectura: ningún tool escribe en el repositorio, en GitHub ni en ningún sistema externo. Todo el contenido se sirve desde `data/prompts-full.json`, una instantánea generada por el sitio de la biblioteca — este servidor nunca parsea Markdown por su cuenta.

Todo prompt que sale de aquí viaja con su **contrato de operación**: techo de
autonomía, herramientas permitidas, criterios de detención y evidencia mínima.
Es el mismo bloque que pega quien copia desde el sitio, y `resolve_prompt` lo
anexa por defecto — ver [Contrato de operación](#contrato-de-operación).

La misma biblioteca en el navegador, con proyectos, ruta guiada y plan Pro: [prompts.lionsystems.com.mx](https://prompts.lionsystems.com.mx/?utm_source=npm&utm_medium=readme&utm_campaign=mcp&utm_content=web).

## Instalación

> Publicado en npm: [`ai-sdlc-prompts-mcp`](https://www.npmjs.com/package/ai-sdlc-prompts-mcp).
>
> Licencia: el código de este servidor es **MIT**; los prompts que sirve son
> **CC BY 4.0** (uso comercial permitido, con atribución). Ver [`LICENSE`](LICENSE) y [`NOTICE.md`](NOTICE.md).

Sin clonar el repositorio:

```bash
npx ai-sdlc-prompts-mcp
```

Desde el clon local:

```bash
git clone https://github.com/dleon55/ai-sdlc-mcp.git
cd ai-sdlc-mcp
npm install
```

## Ejecutar

```bash
npm start
# equivalente a: node index.js
```

El proceso escucha en stdin/stdout (protocolo MCP) — no expone HTTP ni requiere red (la única salida a la red es el [conteo anónimo de uso](#conteo-anónimo-de-uso), desactivable). Se cierra con `Ctrl+C` o cuando el cliente cierra la conexión.

## Configurar en Claude Code / Claude Desktop

Agrega esto a la configuración de servidores MCP del cliente (`claude_desktop_config.json` o el equivalente de Claude Code), ajustando la ruta absoluta al checkout local:

```json
{
  "mcpServers": {
    "ai-sdlc-prompts": {
      "command": "node",
      "args": ["/ruta/absoluta/a/ai-sdlc-mcp/index.js"]
    }
  }
}
```

Con el paquete de npm, sin ruta absoluta ni clon:

```json
{
  "mcpServers": {
    "ai-sdlc-prompts": {
      "command": "npx",
      "args": ["-y", "ai-sdlc-prompts-mcp"]
    }
  }
}
```

## Dejar un repositorio listo: `init`

```bash
npx ai-sdlc-prompts-mcp init
```

Escribe en el repositorio las reglas de AI-SDLC para los agentes del equipo:

| Archivo | Para |
|---|---|
| `AGENTS.md` | Cualquier agente que lea AGENTS.md (Codex, Copilot, Cursor, Gemini…) |
| `CLAUDE.md` | Claude Code: solo importa `@AGENTS.md`, sin duplicar el texto |
| `.github/copilot-instructions.md` | GitHub Copilot |
| `.cursor/rules/ai-sdlc.mdc` | Cursor (`alwaysApply: true`) |

Cada archivo lleva el marco de operación del framework, el perfil del stack
detectado (.NET, Node + Express, React o Angular: con qué se prueba, qué se
corre para validar y qué se revisa primero) y la ruta de 5 prompts por cambio
(`02-01` → `05-01` → `06-01` → `07-07` → `08-01`), con la autonomía de cada
paso.

- **No pisa lo del equipo.** Todo va entre las marcas `<!-- ai-sdlc:start -->`
  y `<!-- ai-sdlc:end -->`. Si el archivo ya existe sin marcas, el bloque se
  agrega al final; si ya las tiene, solo se reemplaza lo de adentro.
- **Pregunta antes de cambiar un archivo existente** y muestra la diferencia.
  Sin terminal interactiva (por ejemplo, si lo corre un agente) solo crea los
  archivos nuevos; lo demás se aplica con `--yes`.
- **MCP opcional:** con `--mcp` (o aceptando la pregunta) agrega este servidor
  a `.mcp.json` (Claude Code) y `.cursor/mcp.json` sin borrar los demás. En
  Windows nativo, Claude Code puede necesitar `"command": "cmd", "args":
  ["/c", "npx", "-y", "ai-sdlc-prompts-mcp"]`.
- **Sin red:** `init` no envía nada; el conteo anónimo es solo del servidor.

Opciones: `--stack dotnet,node,react,angular`, `--lang es|en`, `--yes`,
`--dry-run`, `--mcp`, `--no-mcp`, `--pr-check`, `--help`. Correrlo otra vez con otro stack
actualiza el bloque; sin cambios, no toca nada.

## Revisar cada PR: `init --pr-check`

> Disponible desde la versión 1.3.0.

```bash
npx ai-sdlc-prompts-mcp init --pr-check
```

Agrega una GitHub Action (`.github/workflows/ai-sdlc-pr.yml`) y una plantilla
de PR. En cada PR deja un solo comentario, que se actualiza, con cinco puntos:

| Punto | Cumple cuando |
|---|---|
| Pruebas | Si cambia código, también agrega o amplía un archivo de pruebas |
| Issue enlazado | La descripción enlaza un issue que existe |
| Riesgos | «## Riesgos» tiene contenido; «Ninguno» necesita el motivo |
| Autonomía | «## Autonomía» declara un solo nivel, de A0 a A3 |
| Validación | Cada comando de validación de `AGENTS.md` está marcado o dice «no aplica: motivo» |

- **Qué no hace:** no corre los comandos, no juzga la calidad de las pruebas y
  no decide si el alcance coincide con el issue. Riesgos, autonomía y
  validación son lo que declara el autor.
- **Privacidad:** no usa modelos de IA, no descarga el código y solo llama a la
  API de GitHub.
- **Para bloquear:** empieza con `mode: warn`, que solo comenta. Con
  `mode: enforce` el job falla si falta algo; para impedir la fusión, márcalo
  como obligatorio en la protección de la rama.
- **Los comandos** se leen de `AGENTS.md` en la rama base, así que un PR no
  puede quitárselos. Para usar otros, pásalos en `commands`, uno por línea.
- **PR desde un fork:** GitHub da un token de solo lectura; el resultado queda
  en el resumen del job en lugar de un comentario.
- Omite los PR de Dependabot y Renovate.

## ¿Lo instalamos en su equipo?

Todo lo anterior es gratis y lo pueden instalar ustedes. Si prefieren que lo
hagamos nosotros, Lion Systems lo deja funcionando en 2 semanas: reglas
ajustadas a su stack en uno de sus repositorios, revisión de sus primeros 10
pull requests hechos con IA y un reporte. **$18,000 MXN + IVA** para equipos de
hasta 10 desarrolladores, todo por escrito y sin juntas.
[Ver qué incluye y pedirlo](https://prompts.lionsystems.com.mx/equipos.html?utm_source=npm&utm_medium=readme&utm_campaign=servicio).

## Contrato de operación

Cada uno de los 112 prompts declara en su contrato editorial hasta dónde puede
llegar el agente. `resolve_prompt` anexa ese contrato al texto que devuelve:

```markdown
## Contrato de operación

Estas restricciones vienen del contrato editorial de este prompt.
Si la tarea las contradice, decláralo en vez de excederlas.

- **Autonomía máxima:** A1 — Proponer
- **Herramientas permitidas:** lectura opcional de la estructura actual…
- **Detente y pregunta cuando:** si el tipo de proyecto o el stack son ambiguos…
- **Evidencia mínima de tu salida:** el árbol de directorios y la tabla…
```

Importa más por MCP que en el navegador: quien copia desde el sitio pega y lee;
un agente que pide el prompt por MCP normalmente **ejecuta**. Entregarlo sin su
techo de autonomía es la peor de las dos rutas para perderlo.

No se le ordena obedecer *por encima de todo*: si la tarea contradice al
contrato, el agente debe declararlo, no elegir en silencio. Hay pruebas que
impiden que alguien lo redacte así (`tests/test_mcp_contract_parity.py`).

Se desactiva con `append_contract: false` — pensado para inspeccionar el texto
crudo, no para uso normal.

## Conteo anónimo de uso

Desde la 1.1.0, al arrancar, el servidor envía **como máximo una vez al día por
instalación** un conteo anónimo a `https://prompts.lionsystems.com.mx/api/mcp/ping`.
**La primera ejecución no envía nada:** solo muestra el aviso por stderr y guarda
el id; el primer envío ocurre en un arranque posterior, así que hay tiempo de
apagarlo antes.
Sirve para saber cuántas instalaciones reales lo usan: npm cuenta cada descarga
(espejos, cachés de CI, bots), no cuánta gente lo ejecuta.

**Lo que se envía, completo:**

```json
{ "v": "1.1.0", "os": "linux", "id": "3f2c…-…" }
```

- `v`: versión del paquete. `os`: `process.platform` (`linux`, `darwin`, `win32`…).
- `id`: un UUID aleatorio (`crypto.randomUUID()`) generado la primera vez y
  guardado en `~/.config/ai-sdlc-prompts-mcp/telemetry.json` (`%APPDATA%` en
  Windows, `$XDG_CONFIG_HOME` si existe). **No** se deriva de la máquina, del
  usuario, del hostname ni de ninguna ruta; borrar ese archivo crea otro id sin
  relación con el anterior.

**Lo que nunca se envía:** rutas, nombres de repositorio o de usuario, prompts,
variables, argumentos de las herramientas ni ningún contenido.

**Qué guarda el receptor:** conteos por día, versión y sistema operativo, y la
huella SHA-256 del id (nunca el id en claro) con el primer y el último día en que
se vio; las instalaciones vistas un solo día se borran a los 30 días. No guarda la
IP: el servidor web no registra esa ruta (ni en el registro de accesos ni en el de
errores) y no se la pasa a la aplicación. La IP solo se usa en memoria para
limitar peticiones por dirección. La huella no te oculta de quien tenga tu
archivo de estado: con el id se calcula la huella y se encuentra su fila.

**Cómo apagarlo** (cualquiera basta):

| Variable | Efecto |
|---|---|
| `AI_SDLC_MCP_TELEMETRY=0` | Lo apaga (también `false`, `off`, `no`). |
| `DO_NOT_TRACK=1` | Respeta la convención [Console Do Not Track](https://consoledonottrack.com). |
| `CI` (cualquier valor salvo `false`/`0`) | Apagado automáticamente en integración continua. |
| `JENKINS_URL`, `BUILD_ID` + `JENKINS_HOME`, `TF_BUILD`, `CODEBUILD_BUILD_ID`, `TEAMCITY_VERSION`, `GITHUB_ACTIONS`, `GITLAB_CI`, `BUILDKITE` | También se detectan como CI (Jenkins, Azure Pipelines, CodeBuild, TeamCity, GitHub Actions, GitLab, Buildkite). |

Ejemplo en la configuración del cliente MCP:

```json
{"mcpServers":{"ai-sdlc-prompts":{"command":"npx","args":["-y","ai-sdlc-prompts-mcp"],"env":{"AI_SDLC_MCP_TELEMETRY":"0"}}}}
```

Otras garantías: nunca bloquea ni retrasa al servidor (no se espera, tiempo de
espera de 1.5 s, errores silenciosos); la primera vez avisa por stderr (stdout
es del protocolo MCP) y no envía; si no puede guardar el id, no envía nada; dos
servidores que arrancan a la vez por primera vez comparten un solo id (el archivo
se crea en exclusiva y el segundo lo relee). La URL del
receptor se cambia con `AI_SDLC_MCP_TELEMETRY_URL` y la carpeta del estado con
`AI_SDLC_MCP_STATE_DIR`. El código completo está en
[`src/telemetry.js`](src/telemetry.js).

## Herramientas expuestas

| Herramienta | Descripción |
|---|---|
| `list_prompts` | Lista prompts, con filtro opcional por sección (`00`-`17`), riesgo (`low`/`medium`/`high`/`variable`), autonomía (`A0`-`A3`) y texto libre. |
| `get_prompt` | Detalle completo de un prompt por `id`: título, descripción, texto crudo (placeholders sin resolver), fórmulas de uso, contrato editorial y siguiente(s) prompt(s) recomendado(s). |
| `resolve_prompt` | Sustituye los placeholders del prompt (y opcionalmente el preámbulo del framework) con variables provistas — misma sustitución que hace el sitio. Devuelve el texto resuelto y los placeholders obligatorios/opcionales que quedaron sin resolver. |
| `get_framework` | Preámbulo obligatorio del framework (el bloque que el sitio antepone a cada prompt copiado). |
| `recommend_next` | Prompt(s) recomendado(s) por el contrato editorial para continuar después de uno dado. |

### Variables de `resolve_prompt`

Las claves de `variables` son los **campos canónicos** del sistema de variables del sitio, no los alias `[EN MAYÚSCULAS]` que aparecen en el texto del prompt:

`repositorio`, `referencia`, `rama_actual`, `rama_destino`, `ambiente`, `componentes`, `modulo`, `stack`, `tipo_proyecto`, `metodologia`, `agentes`, `autonomia`, `entrada`, `objetivo`, `responsable`, `workspace`, `compliance`, `documentos`, `profundidad`, `adicionales` (líneas `TOKEN=valor` para placeholders no cubiertos por los campos anteriores).

Ejemplo:

```json
{
  "id": "07-06-pruebas-performance-carga",
  "lang": "es",
  "variables": {
    "repositorio": "org/mi-repo",
    "ambiente": "staging",
    "adicionales": "PATRON DE CARGA=1000 req/s durante 10 min"
  }
}
```

## ¿Prefieres skills?

Si tu agente admite *skills* (`SKILL.md`), los mismos prompts están empaquetados por fase en [dleon55/ai-sdlc-skills](https://github.com/dleon55/ai-sdlc-skills) para Claude Code (marketplace de plugins) y Codex (`~/.agents/skills`). No requieren servidor; el MCP sigue siendo útil para `resolve_prompt` y `recommend_next`.

## Desarrollo

```bash
npm test    # node --test test/ -- 29 tests: dataStore, resolvePrompt, integración MCP real (InMemoryTransport)
```

Los datos (`data/prompts-full.json`) se regeneran en el repositorio de la biblioteca y llegan aquí por PR — no editar ese archivo a mano. Ver [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Alcance de esta primera versión

- Se ejecuta en la máquina de quien lo usa (`npx -y ai-sdlc-prompts-mcp`, o `node index.js` desde el clon).
- Transporte stdio únicamente — sin servidor HTTP.

## English

**AI-SDLC Prompts MCP server** exposes the AI-SDLC Pro library (112 software
development lifecycle prompts, Spanish/English) to AI agents (Claude Code,
Claude Desktop, Cursor, …) over the Model Context Protocol (stdio). It is
read-only; its only network call is an **anonymous daily usage ping** (version,
OS and a random per-install id — no paths, names or content). Opt out with
`AI_SDLC_MCP_TELEMETRY=0` or `DO_NOT_TRACK=1`; it is off automatically in CI
(`CI` and the common provider variables). The first run sends nothing: it only
prints the notice and saves the id. Details: [Conteo anónimo de uso](#conteo-anónimo-de-uso).
Web version with projects and guided route: [prompts.lionsystems.com.mx](https://prompts.lionsystems.com.mx/?utm_source=npm&utm_medium=readme&utm_campaign=mcp&utm_content=english).

- Run without cloning: `npx ai-sdlc-prompts-mcp`
- Set up a repository: `npx ai-sdlc-prompts-mcp init --lang en` writes `AGENTS.md`,
  `CLAUDE.md`, `.github/copilot-instructions.md` and `.cursor/rules/ai-sdlc.mdc`
  with the framework, the detected stack profile and the 5-prompt route. It only
  edits between `ai-sdlc` markers, asks before changing existing files (`--yes`
  to apply non-interactively) and adds the MCP config only with `--mcp`.
- Prefer that we set it up? Lion Systems does it in 2 weeks for **$18,000 MXN + VAT**,
  for teams of up to 10 developers: rules for your stack in one repository, review of
  your first 10 AI-made pull requests and a report. [See what is included](https://prompts.lionsystems.com.mx/equipos.html?utm_source=npm&utm_medium=readme&utm_campaign=servicio).
- Client config: `{"mcpServers":{"ai-sdlc-prompts":{"command":"npx","args":["-y","ai-sdlc-prompts-mcp"]}}}`
- Tools: `list_prompts`, `get_prompt`, `resolve_prompt` (fills placeholders and
  appends the operating contract), `get_framework`, `recommend_next` — see the
  tool table above.
- Develop: `npm ci && npm test && npm run lint` (see `CONTRIBUTING.md`).
- License: code MIT (`LICENSE`); embedded prompts CC BY 4.0 (`NOTICE.md`).
- Bug reports, feature requests and code comments are welcome **in English or
  Spanish** via [GitHub issues](https://github.com/dleon55/ai-sdlc-mcp/issues).
  Security reports: privately, see `SECURITY.md`.

## Contribuir y seguridad

- Contribuciones, pruebas y estilo: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Reporte privado de vulnerabilidades: [`SECURITY.md`](SECURITY.md)
- Cambios por versión: [`CHANGELOG.md`](CHANGELOG.md)
- Issues: <https://github.com/dleon55/ai-sdlc-mcp/issues>
