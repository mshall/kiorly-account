---
guideId: acc-email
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

# Agregar, confirmar o quitar su correo electrónico

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Cualquier titular que quiera asociar un correo a la cuenta (opcional).
- **Resultado:** Su correo queda confirmado en la cuenta, o se quita.

El correo es opcional. Confirmarlo con un código de 6 dígitos lo vincula a su cuenta y añade otra vía de contacto para mensajes de la cuenta. Esta guía no describe iniciar sesión con correo; para eso use el código a su número móvil o una llave de acceso.

## 2. Dónde empezar

- **Ruta:** **Seguridad** › **Correo electrónico (opcional)**
- **Abrir directamente:** `/account/security`
- **En el teléfono:** Funciona en el navegador del teléfono.

## 3. Antes de empezar

- Ha iniciado sesión en Kiorly Passport.
- Puede abrir el buzón que agrega. El código caduca a los 10 minutos.

## 4. Pasos

1. Abra **Seguridad**.
2. En **Dirección de correo electrónico**, escriba su dirección de correo. _(Si no hay un correo confirmado en la cuenta)_
3. Seleccione **Enviar código**. _(Si no hay un correo confirmado en la cuenta)_
4. En **Código del correo electrónico**, escriba el código de 6 dígitos del correo. _(Si no hay un correo confirmado en la cuenta)_
5. Seleccione **Confirmar correo electrónico**. _(Si no hay un correo confirmado en la cuenta)_

## 5. Si su pantalla es diferente

- **¿Ya se envió un código?** Verá **Hace un momento se envió un código a su dirección. Introdúzcalo a continuación o use otra dirección para recibir uno nuevo.** Haga el paso 4, o elija **Usar otra dirección** / **Enviar un código nuevo** para reiniciar.
- **¿Ya hay un correo confirmado?** Los pasos 2 a 5 no aplican. Solo está **Quitar el correo electrónico** (pasos 6 y 7).

## 6. Lo que debe ver

Tras confirmar: **Correo electrónico confirmado.** Tras quitar: **Correo electrónico eliminado.**

## 7. Corregir, cancelar o revertir

- Quite una dirección equivocada con los pasos 6 y 7 y agregue la correcta.
- Quitar solo desvincula la dirección; puede agregarla de nuevo más tarde.

## 8. Problemas frecuentes

- **Lo que ve:** **Introduzca una dirección de correo electrónico válida.**
  - **Motivo probable:** La dirección no es válida.
  - **Siguiente paso seguro:** Revise la ortografía e inténtelo de nuevo.
- **Lo que ve:** **Esta dirección de correo electrónico ya está verificada en otra cuenta.**
  - **Motivo probable:** Otra cuenta ya usa esa dirección.
  - **Siguiente paso seguro:** Use otra dirección; no intente apropiarse de la cuenta de otra persona.
- **Lo que ve:** **Ese código no es correcto.**
  - **Motivo probable:** El código es incorrecto o caducó.
  - **Siguiente paso seguro:** Elija **Enviar un código nuevo** y use el código más reciente.
- **Lo que ve:** **Se envió un código hace un momento. Espere un minuto antes de pedir otro.**
  - **Motivo probable:** Pidió un código nuevo demasiado pronto.
  - **Siguiente paso seguro:** Espere un minuto e inténtelo de nuevo.

## 9. Relacionado, preguntas frecuentes y comentarios

- Agregar o quitar una llave de acceso (guía acc-passkey).
- Activar una aplicación de autenticación (guía acc-totp).

**No recibí el correo.**

Revise el spam y la ortografía, espere un minuto y pida un código nuevo. En entornos de prueba los mensajes van a un buzón de desarrollo, no a un buzón real.

**Última verificación:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
