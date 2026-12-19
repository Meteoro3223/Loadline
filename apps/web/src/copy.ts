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

  // Courses screen (P2-T8).
  coursesSubtitle: "Organiza tus asignaturas para agrupar las tareas de cada materia.",
  coursesNew: "Nueva asignatura",
  coursesShowArchived: "Ver archivadas",
  coursesLoading: "Cargando asignaturas…",
  coursesError: "No se han podido cargar las asignaturas.",
  coursesRetry: "Reintentar",
  coursesEmpty: "Todavía no tienes asignaturas.",
  coursesEmptyArchived: "No hay asignaturas que mostrar con este filtro.",
  coursesCreateFirst: "Crear tu primera asignatura",
  courseArchivedBadge: "Archivada",
  courseEdit: "Editar",
  courseArchive: "Archivar",
  courseUnarchive: "Desarchivar",
  courseDelete: "Eliminar",
  courseDeleteConfirm: (name: string): string =>
    `¿Eliminar la asignatura «${name}»? Sus tareas quedarán sin asignatura.`,
  courseFormCreateTitle: "Nueva asignatura",
  courseFormEditTitle: "Editar asignatura",
  courseNameLabel: "Nombre",
  courseCodeLabel: "Código (opcional)",
  courseColorLabel: "Color",
  courseNameError: "Escribe un nombre de hasta 120 caracteres.",
  courseCodeError: "El código puede tener hasta 32 caracteres.",
  courseColorError: "Elige un color válido.",
  formSave: "Guardar",
  formSaving: "Guardando…",
  formCancel: "Cancelar",
  formServerError: "El servidor ha rechazado los datos. Revisa los campos e inténtalo de nuevo.",
  actionError: "No se ha podido completar la acción. Inténtalo de nuevo.",

  // Tasks screen (P2-T8).
  tasksSubtitle: "Tus tareas ordenadas por fecha de entrega.",
  tasksNew: "Nueva tarea",
  tasksLoading: "Cargando tareas…",
  tasksError: "No se han podido cargar las tareas.",
  tasksEmpty: "No hay tareas que mostrar con estos filtros.",
  tasksCreateFirst: "Crear tu primera tarea",
  tasksFilterStatus: "Estado",
  tasksFilterCourse: "Asignatura",
  tasksFilterAllStatuses: "Todas",
  tasksFilterAllCourses: "Todas las asignaturas",
  taskNoCourse: "Sin asignatura",
  taskArchivedCourse: "Asignatura archivada",
  taskDueLabel: "Entrega",
  taskRemainingLabel: "Te quedan",
  taskComplete: "Completar",
  taskReopen: "Reabrir",
  taskEdit: "Editar",
  taskDelete: "Eliminar",
  taskDeleteConfirm: (title: string): string => `¿Eliminar la tarea «${title}»?`,
  taskFormCreateTitle: "Nueva tarea",
  taskFormEditTitle: "Editar tarea",
  taskTitleLabel: "Título",
  taskDescriptionLabel: "Descripción (opcional)",
  taskCourseLabel: "Asignatura (opcional)",
  taskTypeLabel: "Tipo",
  taskImportanceLabel: "Importancia",
  taskDueAtLabel: "Fecha y hora de entrega",
  taskEstimateLabel: "Tiempo estimado",
  taskRemainingFormLabel: "Tiempo restante",
  taskHoursLabel: "Horas",
  taskMinutesLabel: "Minutos",
  taskStatusLabel: "Estado",
  taskTitleError: "Escribe un título de hasta 200 caracteres.",
  taskDescriptionError: "La descripción puede tener hasta 2000 caracteres.",
  taskDueAtError: "Indica una fecha y hora de entrega válidas.",
  taskEstimateError: "Indica una estimación válida (horas y minutos no negativos).",
  taskRemainingError: "Indica un tiempo restante válido (horas y minutos no negativos).",
  taskFieldError: "Revisa este campo.",
} as const;

export const TASK_TYPE_LABELS = {
  ASSIGNMENT: "Entrega",
  PROJECT: "Proyecto",
  EXAM: "Examen",
  STUDY: "Estudio",
  OTHER: "Otro",
} as const;

export const TASK_IMPORTANCE_LABELS = {
  LOW: "Baja",
  MEDIUM: "Media",
  HIGH: "Alta",
} as const;

export const TASK_STATUS_LABELS = {
  TODO: "Pendiente",
  IN_PROGRESS: "En curso",
  DONE: "Completada",
} as const;
