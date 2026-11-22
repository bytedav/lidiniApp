/**
 * Campos que NO forman parte de los datos guardables de Configuración:
 * borradores de texto (buscadores, "agregar región", confirmaciones, contraseñas, etc.).
 * Escribir en ellos NO debe marcar el formulario como "sin guardar" ni disparar el autoguardado,
 * porque todavía no hay ningún cambio real que guardar.
 *
 * Para excluir un campo concreto basta con ponerle `data-dirty-ignore` (o a cualquier ancestro).
 */
export const isDraftOnlyField = (el: Element | null | undefined): boolean => {
  if (!el || typeof (el as HTMLElement).closest !== 'function') return false;
  const node = el as HTMLElement;
  if (node.closest('[data-dirty-ignore]')) return true;
  if (node instanceof HTMLInputElement) {
    const type = (node.type || '').toLowerCase();
    if (type === 'search' || type === 'password') return true;
  }
  return false;
};
