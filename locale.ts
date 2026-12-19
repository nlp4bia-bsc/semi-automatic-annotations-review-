// Only the display preference is stored in the browser. The service keeps
// stable field names and project data regardless of the interface language.
const key = "dt4h.language";
export const language = () =>
  document.documentElement.lang === "es" ? "es" : "en";
export function setLanguage(value: string) {
  document.documentElement.lang = value === "es" ? "es" : "en";
  try {
    localStorage.setItem(key, language());
  } catch {
    /* Storage may be disabled. */
  }
}
try {
  if (localStorage.getItem(key) === "es") document.documentElement.lang = "es";
} catch {
  /* English by default. */
}
export const tr = (english: string, spanish: string) =>
  language() === "es" ? spanish : english;

const bands: Record<string, string> = {
  "sin puntuación comparable": "no comparable score",
  baja: "low",
  media: "medium",
  alta: "high",
  "muy alta": "very high",
};
export const displayBand = (v: string) =>
  language() === "en" ? (bands[v] ?? v) : v;
export function displayGroup(group: string) {
  const parts = group.split(" / ");
  const band = parts.pop();
  const field = parts.pop();
  const names = {
    mention: tr("Mention", "Mención"),
    negation: tr("Negation", "Negación"),
    uncertainty: tr("Uncertainty", "Incertidumbre"),
  };
  return [...parts, names[field] ?? field, displayBand(band)].join(" / ");
}

// API status, validation and import messages. Preserve input filenames,
// document content and the free-text suffix of validation errors.
const english: Record<string, string> = {
  "Etiqueta inválida": "Enter a label of up to 96 printable characters.",
  "Máximo de 128 etiquetas": "A project can have up to 128 labels.",
  "Usuario no disponible":
    "Enter the exact username of another approved account.",
  "Sin revisar": "Not reviewed",
  Enviado: "Submitted",
  Borrador: "Draft",
  "Versión distinta o cerrada. Recargue antes de continuar.":
    "The review changed or was closed. Reload before continuing.",
  "Campo desconocido": "Unknown field",
  "Sin operaciones": "Nothing to undo",
  "Falta valor de atributo": "Missing attribute value",
  "Quedan decisiones pendientes": "Some decisions are still pending",
  "Seleccione una mención": "Select a mention",
  "Campo no aplicable": "Field does not apply",
  "Comentario inválido": "Invalid comment",
  "Elija un valor o no determinable": "Choose a value or Undetermined",
  "Acción inválida": "Invalid action",
  "Mención duplicada": "Duplicate mention",
  "Solicitud inválida": "Invalid request",
  "Campo inválido": "Invalid field",
  "Registro duplicado o no válido": "Duplicate or invalid record",
  "Solicitud no válida": "Invalid request",
  "Almacenamiento no disponible. Reintente.":
    "Storage unavailable. Please try again.",
  "Formato no válido": "Invalid format",
  "Usuario o contraseña inválidos": "Invalid username or password",
  "Espere un minuto": "Wait one minute and try again",
  "Nombre no disponible": "Username unavailable",
  "Mínimo 8 caracteres": "Enter at least eight characters",
  "Acceso no autorizado o pendiente": "Access denied or awaiting approval",
  "Clave actual incorrecta": "Incorrect current password",
  "Clave actual incorrecta o nueva de menos de 8 caracteres":
    "Incorrect current password or new password shorter than eight characters",
  "Zoom inválido": "Invalid zoom",
  "Esquema demasiado grande": "Schema too large",
  "Esquema no válido": "Invalid schema",
  "Aplicabilidad no válida": "Invalid applicability rules",
  "Lote demasiado grande": "Batch too large",
  "Vista previa caducada o distinta. Repita la vista previa.":
    "The preview expired or changed. Preview the batch again.",
  "Lote distinto": "The batch has changed",
  "Asignación inválida": "Invalid assignment",
  "Rol inválido": "Invalid role",
  "Pestaña inválida": "Invalid tab",
  "Tiempo inválido": "Invalid time",
  "Sesión pausada. Reabra el documento.":
    "Session paused. Reopen the document.",
  "Intervalo continuo incompatible": "Invalid continuous span",
  "Fragmento distinto de text[inicio:fin]":
    "The span does not match text[start:end]",
  "Etiqueta desconocida": "Unknown label",
  "Atributo no válido": "Invalid attribute",
  "Esquema excesivo o versión no válida": "Schema too large or invalid version",
  "Etiqueta o inactividad inválida": "Invalid label or idle timeout",
  "Nombre y etiquetas únicas obligatorios": "Enter a name and unique labels",
  "Flujo inválido": "Invalid workflow",
  "Inactividad o cortes inválidos": "Invalid timeout or thresholds",
  "Definición de atributo inválida": "Invalid attribute definition",
  "Se requieren negación e incertidumbre binarias":
    "Negation and uncertainty must be binary",
  "La confianza NEL se conserva exclusivamente como enlace":
    "NEL confidence is reserved for linking",
  "Mapa desconocido": "Unknown mapping",
  "Límite de documentos o de texto excedido":
    "Document count or text length limit exceeded",
  "Falta identificador o texto": "Missing identifier or text",
  "Documento duplicado o texto discrepante":
    "Duplicate document or mismatched text",
  "Asociación ambigua o texto ausente": "Ambiguous match or missing text",
  "Nombre duplicado": "Duplicate filename",
  "Nombre demasiado largo": "Filename too long",
  "fallo de procesamiento": "processing failed",
  "TXT asociado ausente o discrepante":
    "Associated TXT file missing or inconsistent",
  "Parquet demasiado grande": "Parquet file too large",
  "Se requieren columnas escalares": "Scalar columns required",
  "Parquet expandido demasiado grande": "Uncompressed Parquet file too large",
  "TSV demasiado grande": "TSV file too large",
  "Tabla demasiado grande": "Table too large",
  "Columnas duplicadas": "Duplicate columns",
  "Indique columnas de identificador y texto o esquema de spans. Detectadas":
    "Specify identifier and text columns or a span schema. Detected",
  "Falta ID": "Missing ID",
  "n_entities incompatible": "Inconsistent n_entities",
  "Fila inválida": "Invalid row",
  "Límite de menciones excedido": "Mention limit exceeded",
  "Desde cero requiere texto sin anotaciones":
    "Annotating from scratch requires unannotated text",
  "Offsets inválidos o discontinuos no admitidos":
    "Invalid or unsupported discontinuous offsets",
  "se omiten identificadores y rutas": "identifiers and paths omitted",
  "Señal inválida": "Invalid cue",
  "Estado inválido": "Invalid state",
  "Puntuación inválida": "Invalid score",
  "Conflicto de atributos": "Conflicting attributes",
  "duplicado agrupado": "duplicate merged",
  "La tabla de spans necesita TXT o corpus asociado":
    "A span table requires a matching TXT file or corpus",
  "Faltan documentos con texto": "No documents with text found",
  "Se conservarán las predicciones. Compruebe la versión del modelo antes de confirmar.":
    "Predictions will be preserved. Check the model version before confirming.",
  "Capa inválida": "Invalid layer",
  "No hay referencias congeladas": "No frozen references",
  "Falta adjudicar alguna nota": "Some notes still need adjudication",
};
export function message(text: string) {
  if (!text || language() === "es") return text;
  const parts = text.split(" · ");
  const last = parts.pop();
  const translated = last.replace(
    /^Adjudique todas las notas antes de exportar\. Hay (\d+) de (\d+) cerradas\.$/,
    "Adjudicate all notes before exporting. $1 of $2 closed.",
  );
  const match = Object.keys(english).find(
    (k) => last === k || last.startsWith(k + " "),
  );
  return [
    ...parts,
    match ? english[match] + last.slice(match.length) : translated,
  ].join(" · ");
}
