---
guideId: fin-plan-upgrade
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

# Ver su plan, comparar planes y mejorar

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Propietarios, administradores de grupo y de clínica pueden cambiar el plan. El resto del personal con acceso a Administración solo puede consultarlo.
- **Resultado:** Su organización está en el plan elegido y hay una tarjeta guardada lista para la renovación.

La página Plan y suscripción muestra su plan actual, su estado, el uso frente a los límites, una comparación de planes, su método de pago y el historial de facturas. Mejorar el plan lo inicia hoy y se renueva automáticamente.

## 2. Dónde empezar

- **Ruta:** **Plan y suscripción**
- **Abrir directamente:** `/plan`
- **En el teléfono:** Los planes se compran y cambian en la web, no en la aplicación. La aplicación muestra **Los planes se gestionan en la web** y enlaza aquí.

## 3. Antes de empezar

- Puede abrir el área de Administración.
- Para cambiar algo es propietario, administrador de grupo o de clínica; si no, los botones están inactivos y verá **Solo el propietario de la organización o un administrador puede cambiar la renovación.**
- Tenga una tarjeta lista: la primera renovación se cobra a la tarjeta guardada o con las opciones de la factura.

## 4. Pasos

1. Abra **Plan y suscripción**.
2. Seleccione **Anual**. _(Si quiere el otro periodo de facturación (el selector está en la tabla de comparación))_
3. Seleccione **Mejorar plan**. _(Si es propietario o administrador)_
4. Seleccione **Acepto y continúo**. _(Si es propietario o administrador + la página le pide aceptar las condiciones vigentes)_
5. En la ventana de confirmación, seleccione **Confirmar mejora**. _(Si es propietario o administrador)_
6. Seleccione **Agregar o cambiar tarjeta**. _(Si es propietario o administrador + no hay tarjeta guardada)_

## 5. Si su pantalla es diferente

- **¿Solo lectura?** Puede leer la comparación y el uso, pero los pasos 3 a 6 no aplican.
- **¿Se muestra el aviso de condiciones?** Verá **Acepte primero los términos** El paso 4 aplica antes de confirmar; si no, omítalo.
- **¿Ya hay tarjeta guardada?** El paso 6 no aplica; la página muestra su tarjeta en lugar de **No hay ninguna tarjeta guardada. Agregue una para que su plan pueda renovarse.**
- **¿Precio mostrado como **Precio por confirmar**?** El botón de mejora queda inactivo; el precio aún no se publicó para ese plan.

## 6. Lo que debe ver

Verá **Su plan se ha actualizado.** La tarjeta del plan actual muestra el plan nuevo y su estado; el historial lista la factura nueva cuando se emite.

## 7. Corregir, cancelar o revertir

- Desactive la renovación automática en cualquier momento (guía fin-renewal). No se borra nada al cambiar de plan.
- Un plan inferior quita algunas funciones tras el periodo; la página las lista en **Si cambia a este plan** antes de decidir.
- Cancelar se hace desactivando la renovación; esta página no tiene un botón aparte de cancelar o pausar.

## 8. Problemas frecuentes

- **Lo que ve:** **No pudimos cargar su plan.**
  - **Motivo probable:** No se pudo cargar el plan.
  - **Siguiente paso seguro:** Elija **Intentar de nuevo**. No mejore el plan hasta que la página cargue y muestre su plan actual.
- **Lo que ve:** Parece que la mejora se hizo dos veces
  - **Motivo probable:** La primera confirmación puede seguir procesándose.
  - **Siguiente paso seguro:** Recargue y revise **Plan actual** y **Historial de facturas**. No confirme de nuevo mientras el estado no esté claro; contacte al soporte de Kiorly con el número de factura.
- **Lo que ve:** **Agregue una tarjeta para que se pueda cobrar la primera renovación.**
  - **Motivo probable:** No hay tarjeta guardada para la primera renovación.
  - **Siguiente paso seguro:** Elija **Agregar o cambiar tarjeta** y termine en la ventana segura que se abre.

## 9. Relacionado, preguntas frecuentes y comentarios

- Activar o desactivar la renovación automática (guía fin-renewal).
- Ver su crédito de Kiorly (guía fin-credit).

**¿Esta guía incluye el precio?**

No. Los precios vienen del catálogo de planes que muestra la página, y el impuesto se añade al facturar cuando corresponde.

**Última verificación:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
