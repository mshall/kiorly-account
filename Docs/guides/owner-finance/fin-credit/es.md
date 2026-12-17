---
guideId: fin-credit
locale: es
dir: ltr
product: kiorly-clinic-web
area: owner-finance
device: web
riskTier: medium
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Consultar su saldo de crédito de Kiorly, su vencimiento y el estado de cuenta

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Personal de la organización con acceso a Administración (normalmente el propietario o el responsable de finanzas).
- **Resultado:** Sabe cuánto crédito hay disponible, qué puede pagar y cuándo vence una parte.

El crédito es un crédito de facturación que reduce lo que debe a Kiorly. No es efectivo, no se puede retirar y no es un recibo de paciente. Los pagos y recibos de pacientes son aparte y aparecen en sus ingresos y facturas, nunca aquí.

## 2. Dónde empezar

- **Ruta:** **Crédito**
- **Abrir directamente:** `/credit`
- **En el teléfono:** Abra la misma página en el navegador del teléfono. La aplicación de negocios no muestra el crédito.

## 3. Antes de empezar

- Puede abrir el área de Administración.
- En esta página no hay botón de recarga. Kiorly agrega el crédito (bienvenida, comisiones devueltas, promociones, recomendaciones, ajustes).

## 4. Pasos

1. Abra **Crédito**.
2. Lea **Crédito disponible** y **Qué puede pagar su crédito**. Luego **Crédito por vencimiento**: el crédito que vence primero se usa primero.
3. Lea **Crédito en su estado de cuenta** del mes. **Coincide con su historial de crédito** confirma que coincide con su historial. _(Si el panel del estado de cuenta muestra un mes con actividad)_

## 5. Si su pantalla es diferente

- **¿No hay crédito?** Verá **No tiene crédito en este momento.** No hay nada que revisar.
- **¿Crédito por vencer?** Un aviso indica que parte del crédito vence; úselo antes pagando comisiones de Kiorly o su suscripción.

## 6. Lo que debe ver

Puede indicar el importe disponible, qué puede pagar, cualquier importe reservado (**Reservado para descuentos de pacientes**) y el próximo vencimiento.

## 7. Corregir, cancelar o revertir

- Esta página no cambia nada, así que no hay nada que deshacer.
- Si un importe parece incorrecto, envíe al soporte de Kiorly el mes del estado de cuenta, la fecha y el tipo de la fila; no repita ningún pago para compensar.

## 8. Problemas frecuentes

- **Lo que ve:** **No se pudo cargar su crédito.**
  - **Motivo probable:** No se pudo cargar el crédito.
  - **Siguiente paso seguro:** Elija **Intentar de nuevo** o recargue más tarde.
- **Lo que ve:** El saldo es menor al esperado
  - **Motivo probable:** Parte puede estar reservada para descuentos de pacientes que usted patrocina, o ya usada para comisiones o la suscripción.
  - **Siguiente paso seguro:** Revise **Reservado para descuentos de pacientes** y **Historial** antes de contactar a soporte.

## 9. Relacionado, preguntas frecuentes y comentarios

- Ver su plan y la renovación (guías fin-plan-upgrade, fin-renewal).

**¿Puedo retirar el crédito o pasarlo a otra clínica?**

No. La página indica que no es efectivo y que no se puede retirar ni mover a otra clínica.

**Última verificación:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
