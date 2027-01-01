# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/);
el proyecto sigue [SemVer](https://semver.org/lang/es/).

## [Sin publicar]

## [1.3.2] - 2027-01-01

### Seguridad
- `hono` 4.13.28 (dependencia del SDK de MCP): corrige varios avisos, entre
  ellos middleware que no corría en algunas rutas con expresiones regulares o
  con `app.mount()`, y flujos que seguían abiertos tras una petición `HEAD`.

### Cambiado
- `@modelcontextprotocol/sdk` 1.32.3. Herramientas de desarrollo al día:
  `eslint` 10.17.0, `globals` 17.15.1 y `minimatch` 11.0.31. No cambia el
  comportamiento del servidor ni de `init`.

## [1.3.1] - 2026-12-30

### Agregado
- README (ES/EN) y mensaje final de `init`: enlace al servicio de instalación
  de 2 semanas. `init` lo muestra en una sola línea, solo en una terminal
  interactiva y cuando escribió algo; no aparece en `--dry-run`, en CI ni
  cuando lo corre un agente, y no se escribe en los archivos del repositorio.

## [1.3.0] - 2026-12-27

### Agregado
- Revisor de PR (`revisor-pr/`), una GitHub Action que comenta en cada PR si
  trae pruebas, issue enlazado, riesgos, un nivel de autonomía (A0 a A3) y los
  comandos de validación del stack. Reglas fijas, sin modelo de IA ni
  dependencias; no descarga ni ejecuta el código del PR y solo llama a la API
  de GitHub. `mode: warn` comenta; `mode: enforce` además falla el job.
- `init --pr-check` instala ese revisor: el flujo `ai-sdlc-pr.yml`, la
  plantilla de PR y la regla para que los agentes la llenen.

## [1.2.0] - 2026-12-25

### Agregado
- Comando `npx ai-sdlc-prompts-mcp init` (`src/init/`): escribe `AGENTS.md`,
  `CLAUDE.md` (que importa `@AGENTS.md`), `.github/copilot-instructions.md` y
  `.cursor/rules/ai-sdlc.mdc` con el marco de operación, el perfil del stack
  detectado (.NET, Node + Express, React, Angular; los de equipos.html) y la
  ruta de 5 prompts. Solo edita entre marcas `ai-sdlc`, pregunta y muestra la
  diferencia antes de cambiar archivos existentes (`--yes` para aplicar sin
  terminal), respeta CRLF y agrega el servidor MCP a `.mcp.json` y
  `.cursor/mcp.json` solo con `--mcp`. No usa la red ni dependencias nuevas.
  Sin argumentos, el binario sigue iniciando el servidor MCP.
- `init`: un error de uso (opción desconocida, `--lang` o `--stack` inválidos,
  carpeta inexistente) imprime el mensaje y la ayuda por stderr y sale con 1,
  sin stack trace. Los errores internos conservan su stack trace.

## [1.1.0] - 2026-12-23

### Agregado
- Conteo anónimo de uso (`src/telemetry.js`): como máximo un ping al día por
  instalación con versión, sistema operativo y un id aleatorio guardado
  localmente. Se apaga con `AI_SDLC_MCP_TELEMETRY=0` o `DO_NOT_TRACK=1`, y
  queda apagado en CI (`CI`, Jenkins, Azure Pipelines, CodeBuild, TeamCity,
  GitHub Actions, GitLab, Buildkite). La primera ejecución solo muestra el
  aviso por stderr y guarda el id; el primer envío es en un arranque posterior.
  El archivo de estado se crea en exclusiva (`wx`), así que dos arranques
  simultáneos no generan dos ids. No bloquea el arranque (tiempo de espera de
  1.5 s, errores silenciosos).

### Corregido
- El servidor reportaba la versión 1.0.2 a los clientes MCP; ahora lee la de
  `package.json`.

## [1.0.4] - 2026-11-29

### Cambiado
- Los enlaces al sitio de la biblioteca en el README y en `homepage` llevan
  UTM (`utm_source=npm`, `utm_campaign=mcp`) para medir cuántas visitas llegan
  desde npm. Sin cambios en el código del servidor.

## [1.0.3] - 2026-11-21

### Cambiado
- `@modelcontextprotocol/sdk` 1.32.0 → 1.32.2.

### Cambiado
- El desarrollo se mueve a su propio repositorio público
  (`dleon55/ai-sdlc-mcp`), con historial conservado desde `mcp-server/` de
  `dleon55/ai-sdlc-prompts`. `repository` en `package.json` y `server.json`
  apunta al repo nuevo.
- `LICENSE` contiene solo la licencia MIT; el aviso CC BY 4.0 del contenido
  pasa a `NOTICE.md`.

### Agregado
- CI con pruebas (Node 18–24), ESLint estricto, `npm audit` y CodeQL.
- `SECURITY.md`, `CONTRIBUTING.md` y este changelog.

## [1.0.2] - 2026-11-01
### Agregado
- Registro en el registro oficial de MCP (`io.github.dleon55/ai-sdlc-prompts`).

## [1.0.1] - 2026-10-31
### Cambiado
- Publicación con *trusted publishing* (OIDC) y procedencia firmada.

## [1.0.0] - 2026-10-31
### Agregado
- Primera versión en npm: 5 herramientas MCP sobre los 112 prompts (ES/EN),
  con contrato de operación anexado por `resolve_prompt`.
