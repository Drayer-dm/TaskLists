/*
 * Claves de Preferences con los datos de cada usuario (todas llevan su uid de Firebase).
 * Están juntas para que "Eliminar mi cuenta" borre exactamente lo mismo que se guarda.
 */

/** Lista de tareas (cifrada) */
export const tasksKey = (uid: string): string => `tareas:v2:${uid}`;

/** Ids borrados que aún no se informan al servidor (cifrada) */
export const deletedKey = (uid: string): string => `tareas-borradas:v2:${uid}`;

/** Versión de la política que aceptó (y cuándo) */
export const consentKey = (uid: string): string => `politica-aceptada:${uid}`;
