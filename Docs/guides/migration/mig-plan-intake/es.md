---
guideId: mig-plan-intake
locale: es
dir: ltr
product: kiorly-migration-hub (entry point in Kiorly Clinic web)
area: migration
device: web
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Planificar una migración de datos con el asistente de migración

## 1. Resultado, a quién va dirigido y qué obtiene

- **Para quién:** Propietarios y responsables que quieren trasladar datos (pacientes, citas, facturación, inventario) de otro sistema a Kiorly for Business.
- **Resultado:** Se registra una solicitud de planificación y un especialista de Migration Hub le contacta. Este asistente no mueve datos.

El asistente registra lo que usa hoy y lo que quiere trasladar, además de su aviso de autorización. Es una toma de datos de planificación. No sube archivos, no asigna campos, no revisa duplicados, no muestra una vista previa de sus datos y no revierte una migración.

## 2. Dónde empezar

- **Ruta:** **Asistente de migración**
- **Abrir directamente:** `/migration`
- **En el teléfono:** Funciona en el navegador del teléfono; use una pantalla mayor para respuestas largas.

## 3. Antes de empezar

- Conoce el nombre de su software actual (o que es papel u hoja de cálculo).
- Está autorizado a hablar por la organización. El acceso a datos reales requiere después un acuerdo de tratamiento firmado.
- No suba bases de datos de pacientes aquí. La página indica que especialistas gestionan la extracción segura tras la autorización.

## 4. Pasos

1. Abra **Asistente de migración**.
2. En **Tipo de negocio**, elija el tipo de negocio que va a migrar.
3. Seleccione **Siguiente**.
4. En **Software actual**, escriba el nombre del fabricante o producto y la versión si la conoce.
5. Seleccione **Siguiente**.
6. En **Entorno**, elija dónde funciona el sistema hoy (elija **Aún no estoy seguro** si duda).
7. Seleccione **Siguiente**.
8. En **Método de migración**, elija cómo se podrían obtener los datos de forma lícita más adelante, por ejemplo **Archivos de exportación oficiales**.
9. Seleccione **Siguiente**.
10. Seleccione **Alcance de la migración** para dejarlo en activada para cada tipo de datos de la primera ola, por ejemplo **Datos demográficos de pacientes**.
11. Seleccione **Siguiente**.
12. Seleccione **Confirmo que la organización autoriza una evaluación de planificación y entiende que el acceso a datos reales requiere un acuerdo de procesamiento firmado antes de la extracción.** para dejarlo en activada, para confirmar que la organización autoriza una evaluación de planificación.
13. Seleccione **Siguiente**.
14. En **Nombre del contacto**, escriba su nombre de contacto (y teléfono si desea que le llamen).
15. Seleccione **Siguiente**.
16. La descarga del agente es solo un marcador deshabilitado. Léalo y continúe; no se instala nada desde esta página.
17. Seleccione **Siguiente**.
18. Seleccione **Siguiente**.
19. Seleccione **Siguiente**.
20. En **Período de cambio preferido (fecha)**, escriba una fecha preferida para el seguimiento del especialista o la planificación del traspaso.
21. Seleccione **Siguiente**.

## 5. Si su pantalla es diferente

- **¿Un aviso dice que Migration Hub no está activado?** Verá **Migration Hub aún no está activado (clinic.migration_hub_v1). Aun así, puede completar este asistente de planificación; la extracción real sigue desactivada.** El asistente registra su plan igualmente, pero la extracción real sigue desactivada.
- **¿Necesita asignar campos, revisar duplicados o ver una vista previa?** Eso no está en este asistente. El paso de asignación solo remite a **Abrir el asistente de importación** para importar archivos, y los campos clínicos y financieros requieren validación. Un especialista decide qué fuentes se pueden leer; la página no promete que toda fuente o formato sea compatible.
- **¿Campos sin completar?** El botón Siguiente sigue inactivo hasta completar el paso actual (por ejemplo software, alcance, casilla de autorización, nombre de contacto, fecha).

## 6. Lo que debe ver

El último paso muestra **Solicitud de planificación registrada. Un especialista de Migration Hub se pondrá en contacto con usted. El marketplace sigue siendo opcional; aquí no se subió ninguna base de datos de pacientes.** y ofrece **Volver a Kiorly Switch**.

## 7. Corregir, cancelar o revertir

- Use **Atrás** para cambiar una respuesta anterior antes del último paso.
- No se escribe nada en sus datos ni se instala nada: no hay nada que revertir. Tras el seguimiento del especialista, cualquier migración real tiene su propia aprobación y no debe darse por reversible.

## 8. Problemas frecuentes

- **Lo que ve:** El asistente dice que Migration Hub no está activado
  - **Motivo probable:** La función está desactivada en este entorno.
  - **Siguiente paso seguro:** Complete igualmente la planificación o contacte al soporte de Kiorly; no envíe archivos de pacientes por otros medios.
- **Lo que ve:** El botón Siguiente no se activa
  - **Motivo probable:** Falta una respuesta obligatoria.
  - **Siguiente paso seguro:** Complete el campo del paso actual (software, nombre de contacto o casilla de autorización).
- **Lo que ve:** Nadie me llamó
  - **Motivo probable:** Solo se registró una solicitud de planificación; no existe un trabajo real.
  - **Siguiente paso seguro:** Contacte al soporte de Kiorly con el nombre de contacto que escribió.

## 9. Relacionado, preguntas frecuentes y comentarios

- Crear o gestionar su organización (guía acc-org-create).
- Solicitar ser proveedor (guía prov-apply-setup).

**¿La migración activa el marketplace de Kiorly?**

No. La página indica que la migración no activa automáticamente el marketplace; el listado sigue siendo opcional.

**Última verificación:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Estado del contenido:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Comentarios:** Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).
