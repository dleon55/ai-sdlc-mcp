// Perfiles por stack para `ai-sdlc-prompts-mcp init`.
//
// El texto es el mismo de la sección «Lo que cambia por stack» de
// https://prompts.lionsystems.com.mx/equipos.html: con qué se prueba, qué se
// corre para validar y qué se revisa primero. Los prompts no cambian por
// lenguaje; solo este bloque de contexto.

export const STACKS = {
  dotnet: {
    name: { es: ".NET (ASP.NET Core)", en: ".NET (ASP.NET Core)" },
    tests: {
      es: "xUnit y Moq o NSubstitute",
      en: "xUnit and Moq or NSubstitute",
    },
    validate: ["dotnet build -warnaserror", "dotnet test", "dotnet format --verify-no-changes"],
    reviewFirst: {
      es: "`[Authorize]` en endpoints nuevos, SQL crudo en EF Core, validación de DTOs y secretos fuera de appsettings",
      en: "`[Authorize]` on new endpoints, raw SQL in EF Core, DTO validation and secrets kept out of appsettings",
    },
  },
  node: {
    name: { es: "Node + Express", en: "Node + Express" },
    tests: { es: "Jest o Vitest y Supertest", en: "Jest or Vitest and Supertest" },
    validate: ["npm run lint", "npm test", "npx tsc --noEmit"],
    reviewFirst: {
      es: "la validación de entrada en cada ruta, el orden de los middlewares, helmet y CORS, y consultas parametrizadas",
      en: "input validation on every route, middleware order, helmet and CORS, and parameterized queries",
    },
  },
  react: {
    name: { es: "React", en: "React" },
    tests: {
      es: "Vitest o Jest y React Testing Library",
      en: "Vitest or Jest and React Testing Library",
    },
    validate: ["npm run lint", "npm test", "npm run build"],
    reviewFirst: {
      es: "`dangerouslySetInnerHTML`, dónde se guardan los tokens, estados de carga y error, y accesibilidad (WCAG 2.1 AA)",
      en: "`dangerouslySetInnerHTML`, where tokens are stored, loading and error states, and accessibility (WCAG 2.1 AA)",
    },
  },
  angular: {
    name: { es: "Angular", en: "Angular" },
    tests: { es: "Jasmine/Karma o Jest y TestBed", en: "Jasmine/Karma or Jest and TestBed" },
    validate: ["ng lint", "ng test --watch=false", "ng build"],
    reviewFirst: {
      es: "`bypassSecurityTrust*`, guards e interceptores, desuscripción de observables y accesibilidad",
      en: "`bypassSecurityTrust*`, guards and interceptors, observable unsubscription and accessibility",
    },
  },
};

export const STACK_IDS = Object.keys(STACKS);

// La ruta de 5 prompts de equipos.html, en orden. La autonomía y el título
// salen de data/prompts-full.json; aquí solo va qué produce cada paso.
export const ROUTE = [
  {
    id: "02-01-analisis-issue",
    output: {
      es: "alcance, actores y criterios de aceptación",
      en: "scope, actors and acceptance criteria",
    },
  },
  {
    id: "05-01-plan-implementacion",
    output: {
      es: "pasos, archivos a tocar y pruebas por paso; propone sin aplicar",
      en: "steps, files to touch and tests per step; proposes without applying",
    },
  },
  {
    id: "06-01-implementacion-multiagente",
    output: {
      es: "cambio por archivo y pruebas corridas, en rama aislada, sin commit ni push",
      en: "change per file and tests run, on an isolated branch, no commit or push",
    },
  },
  {
    id: "07-07-implementacion-pruebas-unitarias",
    output: {
      es: "casos derivados de los criterios del paso 1, con su resultado",
      en: "cases derived from the step 1 criteria, with their result",
    },
  },
  {
    id: "08-01-revision-completa-pr",
    output: {
      es: "calidad, seguridad y cumplimiento antes de fusionar",
      en: "quality, security and compliance before merging",
    },
  },
];
