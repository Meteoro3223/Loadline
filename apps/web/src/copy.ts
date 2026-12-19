// Single display name for the project (see AGENTS.md).
export const APP_NAME = "Loadline";

// Centralised UI copy in Spanish (es-ES). No i18n framework in v1.
export const COPY = {
  navLabel: "Navegación principal",
  navToday: "Hoy",
  navTasks: "Tareas",
  navCourses: "Asignaturas",
  navAvailability: "Disponibilidad",

  workspaceLoading: "Preparando tu espacio de trabajo…",
  workspaceError: "No se ha podido preparar tu espacio de trabajo.",
  workspaceRetry: "Reintentar",

  todayTitle: "Hoy",
  todayPlaceholder:
    "Aquí verás qué deberías hacer hoy para llegar a tus entregas sin sobrecargarte, con el porqué de cada recomendación.",
  tasksTitle: "Tareas",
  tasksPlaceholder:
    "Aquí podrás crear y gestionar tus tareas con fecha de entrega, importancia y tiempo estimado.",
  coursesTitle: "Asignaturas",
  coursesPlaceholder:
    "Aquí podrás organizar tus asignaturas para agrupar las tareas de cada materia.",
  availabilityTitle: "Disponibilidad",
  availabilityPlaceholder:
    "Aquí podrás ajustar cuántos minutos tienes disponibles cada día de la semana.",

  notFoundTitle: "Página no encontrada",
  notFoundBody: "La página que buscas no existe o se ha movido.",
  notFoundBack: "Volver a Hoy",

  healthTitle: "Estado del servicio",
  healthSubtitle: "Comprobación de la API y la base de datos.",
  healthLoading: "Comprobando el estado del servicio…",
  healthOk: "Servicio disponible",
  healthDegraded: "Servicio degradado: la base de datos no responde.",
  healthError: "No se ha podido contactar con la API.",
  healthRetry: "Reintentar",
  apiLabel: "API",
  dbLabel: "Base de datos",
} as const;
