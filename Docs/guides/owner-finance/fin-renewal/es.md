---
guideId: fin-renewal
locale: es
dir: ltr
product: kiorly-clinic-web
area: owner-finance
device: web
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Activar o desactivar la renovación automática (y qué pasa si una renovación falla)

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Propietarios, administradores de grupo y de clínica.
- **Resultado:** Su plan se renueva solo (activada) o termina en la fecha indicada y pasa al plan gratuito (desactivada).

La renovación automática cobra su tarjeta guardada al final de cada periodo. Desactivarla mantiene su plan hasta la fecha de fin y luego la organización pasa al plan gratuito. No se borra nada.

## 2. Dónde empezar

- **Ruta:** **Plan y suscripción** › **Renovación automática**
- **Abrir directamente:** `/plan`
- **En el teléfono:** Hágalo en la página web; la aplicación no gestiona planes.

## 3. Antes de empezar

- Es propietario, administrador de grupo o de clínica. Si no, verá **Solo el propietario de la organización o un administrador puede cambiar la renovación.**
- El interruptor no está bloqueado. Si soporte lo fijó, verá **Activada por el soporte de Kiorly. Comuníquese con el soporte para cambiarla.** o **Desactivada por el soporte de Kiorly. Comuníquese con el soporte para cambiarla.**
- Lea qué cambia en el plan gratuito antes de desactivarla.

## 4. Pasos

1. Abra **Plan y suscripción**.
2. Seleccione **Renovación automática** para dejarlo en desactivada (o activada).
3. Seleccione **Entiendo que mi plan pasa al plan gratuito el {{date}}.** para dejarlo en activada, para confirmar que entiende que el plan pasa al gratuito en la fecha indicada. _(Si va a desactivar la renovación)_
4. En la ventana de confirmación, seleccione **Desactivar la renovación**. _(Si va a desactivar la renovación)_

## 5. Si su pantalla es diferente

- **¿La está activando?** Los pasos 3 y 4 no aplican. El interruptor cambia de inmediato y la tarjeta guardada se cobra en la próxima renovación.
- **¿Pago vencido?** El estado muestra **Pago vencido**. Kiorly reintenta y le recuerda; tras los días indicados la organización pasa al plan gratuito sin bloquear ni borrar nada. Agregue o cambie la tarjeta (guía fin-plan-upgrade). No pague dos veces: revise primero **Historial de facturas**.
- **¿El plan ya terminó?** Verá **Está en el plan gratuito. Mejore su plan para recuperar más funciones.** No hay nada que desactivar.

## 6. Lo que debe ver

Verá **La renovación automática está desactivada.** (desactivada) o **La renovación automática está activada.** (activada), y la línea bajo el interruptor indica cuándo termina o se renueva el plan.

## 7. Corregir, cancelar o revertir

- Vuelva a activar la renovación con el mismo interruptor antes de la fecha de fin.
- Cuando ya pasó al plan gratuito, mejore de nuevo (guía fin-plan-upgrade); las funciones perdidas vuelven completas.

## 8. Problemas frecuentes

- **Lo que ve:** **Activada por el soporte de Kiorly. Comuníquese con el soporte para cambiarla.**
  - **Motivo probable:** El soporte de Kiorly fijó el ajuste.
  - **Siguiente paso seguro:** Contacte al soporte de Kiorly para cambiarlo.
- **Lo que ve:** **Solo el propietario de la organización o un administrador puede cambiar la renovación.**
  - **Motivo probable:** Su cuenta no es propietaria ni administradora.
  - **Siguiente paso seguro:** Pida al propietario o a un administrador que lo cambie.
- **Lo que ve:** La lista de facturas muestra «Due» tras una renovación
  - **Motivo probable:** El cobro puede estar procesándose o haber fallado.
  - **Siguiente paso seguro:** Espere a que el estado se estabilice y revise **Historial de facturas**; contacte al soporte de Kiorly antes de pagar de nuevo.

## 9. Relacionado, preguntas frecuentes y comentarios

- Ver su plan y mejorarlo (guía fin-plan-upgrade).
- Crédito de Kiorly (guía fin-credit).

**¿Hay un botón de reembolso?**

No en esta página. Los reembolsos y la conciliación los gestiona el soporte de Kiorly; envíeles el número de factura.

**Última verificación:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
