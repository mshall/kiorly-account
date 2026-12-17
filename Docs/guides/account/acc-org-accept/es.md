---
guideId: acc-org-accept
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

# Aceptar o rechazar una invitación a una organización

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Un compañero que recibió una invitación.
- **Resultado:** Se une a la organización, o la invitación se rechaza.

Las invitaciones enviadas a su número móvil verificado aparecen en la página Organizaciones. Si le dieron un código de invitación, puede escribirlo.

## 2. Dónde empezar

- **Ruta:** **Establecimientos** › **Invitaciones**
- **Abrir directamente:** `/account/orgs`
- **En el teléfono:** Funciona en el navegador del teléfono.

## 3. Antes de empezar

- Ha iniciado sesión con el Kiorly Passport que posee el número invitado.
- La invitación no ha caducado ni se ha retirado.

## 4. Pasos

1. Abra **Establecimientos**.
2. Seleccione **Aceptar**. _(Si la invitación aparece en Invitaciones)_
3. En **Código de invitación**, escriba el código de invitación que recibió (al menos 16 caracteres). _(Si tiene un código de invitación en su lugar)_
4. Seleccione **Aceptar invitación**. _(Si tiene un código de invitación en su lugar)_
5. Seleccione **Rechazar**. _(Si no desea unirse)_

## 5. Si su pantalla es diferente

- **¿La invitación aparece en la lista?** Haga el paso 2 (o el 5 para rechazar). Los pasos 3 y 4 no aplican.
- **¿Solo tiene un código?** Haga los pasos 3 y 4. El botón queda inactivo mientras el código sea corto.

## 6. Lo que debe ver

Verá **Se ha unido al establecimiento.** y la organización aparece en **Establecimientos**. Tras rechazar verá **Invitación rechazada.**

## 7. Corregir, cancelar o revertir

- Para salir más tarde, use **Salir del establecimiento** en la tarjeta de la organización (guía acc-org-members).
- Una invitación rechazada no se puede reabrir; pida al propietario que envíe otra.

## 8. Problemas frecuentes

- **Lo que ve:** **Esa invitación ha caducado.**
  - **Motivo probable:** La invitación superó su fecha de caducidad.
  - **Siguiente paso seguro:** Pida al propietario o administrador que envíe una nueva.
- **Lo que ve:** **Esa invitación se envió a un número distinto.**
  - **Motivo probable:** Ha entrado con un Passport distinto al del número invitado.
  - **Siguiente paso seguro:** Entre con el Passport que posee el número móvil invitado.
- **Lo que ve:** **Esa invitación fue retirada.**
  - **Motivo probable:** Quien la envió la retiró.
  - **Siguiente paso seguro:** Pídale una nueva si fue un error.

## 9. Relacionado, preguntas frecuentes y comentarios

- Invitar a un compañero (guía acc-org-invite).
- Cambiar de espacio de trabajo (guía acc-workspace).

**¿Obtengo acceso a datos de pacientes al aceptar?**

Unirse da una indicación de rol en la organización. Lo que puede abrir en cada producto se define en ese producto.

**Última verificación:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
