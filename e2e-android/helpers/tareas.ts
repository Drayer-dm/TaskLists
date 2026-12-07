import { $, $$ } from '@wdio/globals';
import type { ChainablePromiseElement } from 'webdriverio';

/*
 * Acciones sobre la lista de tareas (interfaz web, hay que estar en el contexto WEBVIEW).
 * Los selectores salen de e2e/fixtures.ts y de src/app/home/home.page.html.
 */

/** Qué hacer con la explicación previa de la app ("Permiso de ubicación") */
export type ExplicacionPermiso = 'continuar' | 'ahora-no' | 'ninguna';

/** Escribe título y descripción en el formulario, sin agregar la tarea */
export async function llenarTarea(titulo: string, descripcion: string): Promise<void> {
  const campos = await $$('app-home ion-input');
  await campos[0].$('input').setValue(titulo);
  await campos[1].$('input').setValue(descripcion);
}

/** Toca "Agregar tarea" */
export async function agregarTarea(): Promise<void> {
  const agregar = $('app-home ion-button.add-button');
  await agregar.waitForClickable({ timeout: 10_000 });
  await agregar.click();
}

/** Escribe título y descripción y toca "Agregar tarea" */
export async function llenarYAgregar(titulo: string, descripcion: string): Promise<void> {
  await llenarTarea(titulo, descripcion);
  await agregarTarea();
}

/** Botón "Tomar foto" del formulario (tarea nueva) */
export function botonTomarFoto(): ChainablePromiseElement {
  return $('app-home ion-button.photo-button');
}

/** Botón de la ventana de explicación de la app (ion-alert.task-alert) */
export function botonExplicacion(texto: 'Continuar' | 'Ahora no'): ChainablePromiseElement {
  return $(`//ion-alert[contains(@class,"task-alert")]//button[contains(., "${texto}")]`);
}

/** Ventana de explicación previa al permiso */
export function ventanaExplicacion(): ChainablePromiseElement {
  return $('ion-alert.task-alert');
}

/** Toca el botón de la explicación indicado y espera a que se cierre */
export async function responderExplicacion(accion: Exclude<ExplicacionPermiso, 'ninguna'>): Promise<void> {
  const boton = botonExplicacion(accion === 'continuar' ? 'Continuar' : 'Ahora no');
  await boton.waitForClickable({ timeout: 15_000 });
  await boton.click();
  await ventanaExplicacion().waitForExist({ reverse: true, timeout: 10_000 });
}

/** Fila de una tarea (el título es texto fijo de la prueba, no datos del usuario) */
export function filaTarea(titulo: string): ChainablePromiseElement {
  return $(`//app-home//ion-item[contains(@class,"task")][contains(., "${titulo}")]`);
}
