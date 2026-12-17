---
guideId: acc-sessions
locale: es
dir: ltr
product: kiorly-passport
area: account
device: web
riskTier: medium
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-account@db80c88
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Ver dónde ha iniciado sesión y cerrar una sesión

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Cualquier titular de cuenta con sesión iniciada.
- **Resultado:** Un dispositivo en el que ya no confía se desconecta de todas las aplicaciones de Kiorly.

La tarjeta Sesiones muestra los dispositivos y aplicaciones donde su cuenta tiene sesión. Puede cerrar una sesión o todas las demás a la vez.

## 2. Dónde empezar

- **Ruta:** **Seguridad** › **Sesiones activas**
- **Abrir directamente:** `/account/security`
- **En el teléfono:** Funciona en el navegador del teléfono. En la aplicación Kiorly for Business use Dispositivos y sesiones (guía bm-devices).

## 3. Antes de empezar

- Ha iniciado sesión en Kiorly Passport.
- Aparece al menos otra sesión. Su sesión actual está marcada y no se puede cerrar aquí.

## 4. Pasos

1. Abra **Seguridad**.
2. Seleccione **Cerrar sesión**. _(Si aparece al menos otra sesión)_
3. En la ventana de confirmación, seleccione **Cerrar sesión**. _(Si aparece al menos otra sesión)_
4. Seleccione **Cerrar todas las demás sesiones**. _(Si aparece al menos otra sesión)_

## 5. Si su pantalla es diferente

- **¿Solo aparece su sesión?** No hay botones para cerrar sesión. Los pasos 2 a 4 no aplican; la lista muestra solo **Esta sesión**.

## 6. Lo que debe ver

Verá **Sesión cerrada.** (una sesión) o **Se cerraron todas las demás sesiones.** (todas las demás). Las sesiones cerradas salen de la lista.

## 7. Corregir, cancelar o revertir

- Una sesión cerrada no se puede restaurar; la persona o el dispositivo vuelve a entrar de la forma habitual.
- Si no reconoce una sesión, cambie también cómo entra: llave de acceso o aplicación de autenticación (guías acc-passkey, acc-totp).

## 8. Problemas frecuentes

- **Lo que ve:** **No hay sesiones.**
  - **Motivo probable:** La lista no encontró registros de sesión.
  - **Siguiente paso seguro:** Recargue la página. Si sigue vacía, cierre sesión y vuelva a entrar.
- **Lo que ve:** Una sesión cerrada sigue en la lista
  - **Motivo probable:** La lista aún no se había actualizado.
  - **Siguiente paso seguro:** Recargue la página; si sigue ahí, repita el paso 2 una vez.

## 9. Relacionado, preguntas frecuentes y comentarios

- Agregar o quitar una llave de acceso (guía acc-passkey).
- Dispositivos y sesiones en la aplicación de negocios (guía bm-devices).

**¿Esto también cierra mi sesión?**

No. Su sesión está marcada **Esta sesión** y sigue abierta.

**Última verificación:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
