---
guideId: acc-passkey
locale: es
dir: ltr
product: kiorly-passport
area: account
device: web
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-account@db80c88
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Agregar o quitar una llave de acceso (passkey)

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Cualquier persona con una cuenta Kiorly Passport, en un dispositivo compatible.
- **Resultado:** Se guarda una llave de acceso en su cuenta (o se quita).

Una llave de acceso le permite entrar con su huella, su rostro o el PIN del dispositivo, sin esperar un código. Esta página sirve para agregar una o quitar una que ya no usa.

## 2. Dónde empezar

- **Ruta:** **Seguridad**
- **Abrir directamente:** `/account/security`
- **En el teléfono:** La misma página funciona en el navegador del teléfono. La compatibilidad depende del teléfono y del navegador.

## 3. Antes de empezar

- Ha iniciado sesión en Kiorly Passport.
- Su navegador y dispositivo admiten llaves de acceso. Si no, la página lo indica y no muestra el botón para agregar.
- Antes de quitar una llave, conserve otra forma de entrar (el código enviado a su número móvil sigue funcionando).

## 4. Pasos

1. Abra **Seguridad**.
2. Seleccione **Añadir una llave de acceso**. _(Si su dispositivo admite llaves de acceso)_
3. Siga el aviso de su dispositivo: huella, rostro o PIN. Espere a que la página lo confirme. _(Si su dispositivo admite llaves de acceso)_
4. Seleccione **Quitar**. _(Si ya hay una llave en la lista)_
5. En la ventana de confirmación, seleccione **Quitar**. _(Si ya hay una llave en la lista)_

## 5. Si su pantalla es diferente

- **¿No hay botón para agregar?** Su navegador o dispositivo no admite llaves de acceso, o aparece **Las llaves de acceso no están disponibles temporalmente.** Los pasos 2 y 3 no aplican.
- **¿La lista está vacía?** Verá **Todavía no hay llaves de acceso.** Los pasos 4 y 5 no aplican.

## 6. Lo que debe ver

Al agregar: **Llave de acceso añadida.** y la nueva llave aparece en la lista. Al quitar: **Llave de acceso eliminada.** y desaparece de la lista.

## 7. Corregir, cancelar o revertir

- Una llave quitada no se puede restaurar. Vuelva a agregarla con **Añadir una llave de acceso**.
- Si cierra el aviso del dispositivo verá **No se añadió la llave de acceso.** No cambió nada; empiece de nuevo en el paso 2.

## 8. Problemas frecuentes

- **Lo que ve:** **Este navegador o dispositivo no admite llaves de acceso.**
  - **Motivo probable:** Este navegador o dispositivo no puede crear llaves de acceso.
  - **Siguiente paso seguro:** Use otro navegador o dispositivo, o siga entrando con el código enviado a su número móvil.
- **Lo que ve:** **Las llaves de acceso no están disponibles temporalmente.**
  - **Motivo probable:** El servidor tiene las llaves de acceso desactivadas por ahora.
  - **Siguiente paso seguro:** Inténtelo más tarde. Sus otras formas de entrar no se ven afectadas.
- **Lo que ve:** **No se añadió la llave de acceso.**
  - **Motivo probable:** El aviso del dispositivo se cerró o caducó.
  - **Siguiente paso seguro:** Seleccione **Añadir una llave de acceso** otra vez y complete el aviso.

## 9. Relacionado, preguntas frecuentes y comentarios

- Activar una aplicación de autenticación (guía acc-totp).
- Ver y cerrar sesiones (guía acc-sessions).

**¿Kiorly guarda mi huella?**

La página indica que las llaves de acceso nunca salen de su dispositivo. Su huella o rostro se queda en el dispositivo.

**Última verificación:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
