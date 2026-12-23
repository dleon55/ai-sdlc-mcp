# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/);
el proyecto sigue [SemVer](https://semver.org/lang/es/).

## [Sin publicar]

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
