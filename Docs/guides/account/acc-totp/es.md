---
guideId: acc-totp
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

# Activar o desactivar la aplicación de autenticación

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Cualquier titular de cuenta. Algunos roles o políticas de la organización la exigen.
- **Resultado:** La verificación en dos pasos con aplicación queda activada (o desactivada) en su cuenta.

Una aplicación de autenticación añade una segunda comprobación al iniciar sesión. Use esta página para configurarla o, si su rol lo permite, desactivarla.

## 2. Dónde empezar

- **Ruta:** **Seguridad** › **Aplicación de autenticación (verificación en dos pasos)**
- **Abrir directamente:** `/account/security`
- **En el teléfono:** Funciona en el navegador del teléfono. Mantenga la aplicación en ese teléfono o en otro dispositivo que pueda consultar.

## 3. Antes de empezar

- Ha iniciado sesión en Kiorly Passport.
- Tiene una aplicación de autenticación instalada en un teléfono u otro dispositivo.
- Para desactivarla podrá hacer una verificación nueva (primero se abre una página de confirmación).

## 4. Pasos

1. Abra **Seguridad**.
2. Seleccione **Configurar**. _(Si la aplicación de autenticación está desactivada)_
3. En su aplicación, escanee el código QR que se muestra o escriba la clave de configuración. _(Si la aplicación de autenticación está desactivada)_
4. En **Código de autenticación**, escriba el código de 6 dígitos que muestra su aplicación en este momento. _(Si la aplicación de autenticación está desactivada)_
5. Seleccione **Confirmar y activar**. _(Si la aplicación de autenticación está desactivada)_

## 5. Si su pantalla es diferente

- **¿Ya está activada?** Verá **La aplicación de autenticación está activada.** Los pasos 2 a 5 no aplican.
- **¿Su rol u organización la exige?** Verá **Su función exige la verificación en dos pasos, por lo que no se puede desactivar.** o **Su establecimiento exige la verificación en dos pasos, por lo que no se puede desactivar.** No hay botón para desactivar; los pasos 6 y 7 no aplican.

## 6. Lo que debe ver

Tras configurarla: **Aplicación de autenticación activada.** y la tarjeta muestra **La aplicación de autenticación está activada.** Tras desactivarla: **Aplicación de autenticación desactivada.** y la tarjeta muestra **La aplicación de autenticación está desactivada.**

## 7. Corregir, cancelar o revertir

- Para deshacer la configuración, desactívela (si no es obligatoria).
- Para deshacer la desactivación, configúrela de nuevo desde el paso 2; hace falta una configuración nueva.

## 8. Problemas frecuentes

- **Lo que ve:** No se acepta el código
  - **Motivo probable:** El código caducó (cambia cada 30 segundos) o la hora del teléfono es incorrecta.
  - **Siguiente paso seguro:** Espere un código nuevo, compruebe que la hora sea automática y escríbalo de nuevo.
- **Lo que ve:** **La verificación en dos pasos es obligatoria para su cuenta. Configúrela ahora o se le guiará en su próximo inicio de sesión.**
  - **Motivo probable:** Su cuenta debe tener verificación en dos pasos.
  - **Siguiente paso seguro:** Configúrela ahora desde el paso 2; si no, se le guiará en el próximo inicio de sesión.

## 9. Relacionado, preguntas frecuentes y comentarios

- Agregar o quitar una llave de acceso (guía acc-passkey).

**Perdí el teléfono con la aplicación.**

Pida ayuda al propietario de su organización o al soporte de Kiorly. Esta página no puede restablecerla sin una verificación nueva.

**Última verificación:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
