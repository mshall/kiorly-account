---
guideId: acc-org-invite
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

# Invitar a un compañero a su organización

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** El propietario de la organización o un administrador.
- **Resultado:** Su compañero tiene una invitación pendiente. Puede verla, y retirarla, en Invitaciones enviadas.

Invite al personal con su número móvil y una indicación de rol. La persona acepta desde su propio Kiorly Passport (guía acc-org-accept).

## 2. Dónde empezar

- **Ruta:** **Establecimientos** › **Gestionar miembros**
- **Abrir directamente:** `/account/orgs`
- **En el teléfono:** Funciona en el navegador del teléfono. Enviar invitaciones no está disponible en la aplicación Kiorly for Business.

## 3. Antes de empezar

- Es propietario o administrador de una organización activa. Los demás miembros no ven **Gestionar miembros**.
- Su compañero tiene, o creará, un Kiorly Passport con ese número móvil.
- El número está en formato internacional.

## 4. Pasos

1. Abra **Establecimientos**.
2. Seleccione **Gestionar miembros**.
3. En **Su número de móvil**, escriba el número móvil del compañero en formato internacional.
4. En **Indicación de función**, elija el rol que corresponde a su puesto (la indicación bajo cada rol lo explica).
5. Seleccione **Enviar invitación**.
6. Seleccione **Revocar**. _(Si una invitación enviada sigue pendiente)_
7. En la ventana de confirmación, seleccione **Revocar**. _(Si una invitación enviada sigue pendiente)_

## 5. Si su pantalla es diferente

- **¿No hay invitaciones pendientes?** Los pasos 6 y 7 no aplican. Las invitaciones aceptadas, caducadas o retiradas muestran un estado sin el botón **Revocar**.
- **¿No es propietario ni administrador?** No se le muestra el botón **Gestionar miembros**. Pida a un propietario o administrador que invite por usted.

## 6. Lo que debe ver

Verá **Invitación enviada por WhatsApp simulado.** y una fila nueva en **Invitaciones enviadas** con estado **Pendiente**. El mensaje nombra el canal de envío del entorno; no lo tome como prueba de que la persona la recibió.

## 7. Corregir, cancelar o revertir

- Para retirarla, use los pasos 6 y 7. Verá **Invitación revocada.** y el estado pasa a **Revocada**; la persona ya no puede usarla.
- Después puede enviar una invitación nueva.

## 8. Problemas frecuentes

- **Lo que ve:** **Introduzca un número de móvil en formato internacional, por ejemplo +201000000001.**
  - **Motivo probable:** El número no está en formato internacional.
  - **Siguiente paso seguro:** Agregue el prefijo del país con el signo más e inténtelo de nuevo.
- **Lo que ve:** **Solo un propietario puede invitar a un propietario.**
  - **Motivo probable:** Solo un propietario puede invitar a alguien como propietario.
  - **Siguiente paso seguro:** Elija otro rol o pida a un propietario que la envíe.
- **Lo que ve:** **Ya es miembro.**
  - **Motivo probable:** Esa persona ya es miembro.
  - **Siguiente paso seguro:** Abra la lista de miembros para cambiar su rol (guía acc-org-members).

## 9. Relacionado, preguntas frecuentes y comentarios

- Aceptar una invitación (guía acc-org-accept).
- Cambiar un rol o quitar a un miembro (guía acc-org-members).

**¿La invitación da acceso a todas las sucursales?**

Da una indicación de rol en la organización. Lo que cada persona puede hacer dentro de un producto se define en ese producto.

**Última verificación:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
