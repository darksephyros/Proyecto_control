# Plataforma de control de acceso

Aplicación web para administrar y probar el control de acceso de un laboratorio: usuarios y roles, recursos protegidos, un motor de autorización (RBAC + ReBAC + ABAC), dispositivos IoT, segmentos de red con reglas ACL y una bitácora de auditoría. En Azure Static Web Apps la autenticación la hace Microsoft Entra ID. Es una página estática (HTML, CSS y JavaScript), así que no necesita base de datos ni instalar dependencias.

Todos los usuarios, equipos y direcciones que trae son de prueba.

## Requisitos

- Un navegador actualizado (Chrome, Edge o Firefox).
- Python 3 o Node.js 18 o superior, para levantar un servidor local.
- Git y una cuenta de GitHub, si se va a publicar en Azure.
- Una suscripción de Azure con acceso a Static Web Apps en el plan gratuito (Free).

## Ejecutar en local

La aplicación usa módulos de JavaScript, por lo que no funciona abriendo `index.html` con doble clic. Hay que servir la carpeta con un servidor.

1. Abre una terminal dentro de la carpeta del proyecto.
2. Ejecuta uno de estos comandos:

   ```
   python -m http.server 8080
   ```

   o

   ```
   npx serve .
   ```

3. Entra a `http://localhost:8080` en el navegador.

## Ejecutar las pruebas

Con Node.js instalado:

```
node tests/run-tests.mjs
```

Al final muestra cuántos casos pasaron (83). Las mismas pruebas se pueden correr desde la pestaña Pruebas de la aplicación.

Para regenerar el plan de pruebas completo (Parte 10) con los ocho campos de cada caso:

```
node tests/run-tests.mjs --md
```

Se escribe en `docs/PLAN_DE_PRUEBAS.md`.

## Publicar en Azure Static Web Apps

La guía detallada, con las capturas que pide el reporte (Partes 11 y 12, MFA y limpieza), está en [`docs/GUIA_AZURE.md`](docs/GUIA_AZURE.md). Resumen:

1. Sube el proyecto a un repositorio de GitHub. No subas archivos `.env`, contraseñas ni llaves; el `.gitignore` ya excluye los más comunes.
2. En el portal de Azure, crea un recurso de tipo **Static Web App**.
3. Llena los datos básicos:
   - Suscripción y grupo de recursos.
   - Nombre de la aplicación.
   - Plan: **Free**. No elijas un plan de pago.
   - Origen: **GitHub**. Autoriza la cuenta y elige el repositorio y la rama (normalmente `main`).
4. En la configuración de compilación:
   - Build Presets: **Custom**.
   - App location: `/`
   - Api location: déjalo vacío.
   - Output location: déjalo vacío.
5. Crea el recurso. Azure agrega un flujo de GitHub Actions al repositorio y hace el primer despliegue.
6. Cuando termine, abre la URL que aparece en la página del recurso.

Cada vez que se haga un cambio en la rama elegida, la aplicación se vuelve a publicar sola. El archivo `staticwebapp.config.json` agrega cabeceras de seguridad, crea las rutas `/login` y `/logout` de Microsoft Entra ID y bloquea el proveedor de GitHub.

Si ya no se va a usar, elimina el recurso desde el portal para que no quede nada activo.

## Uso básico

**Iniciar sesión.** En Azure, primero pulsa *Iniciar sesión con Microsoft* (Entra ID); sin esa sesión la aplicación no deja continuar. En local la autenticación se simula. Después, arriba a la derecha, elige un usuario de la lista y presiona Iniciar sesión. Cada usuario tiene un rol (Administrador, Profesor, Técnico, Estudiante o Auditor) y la aplicación muestra o permite cosas distintas según el rol. Para cambiar de usuario, cierra la sesión y elige otro.

**Usuarios.** Muestra los usuarios que el rol actual puede ver. El Administrador puede registrar usuarios, modificarlos, activarlos o desactivarlos, darlos de baja y cambiarles el rol. Cualquier usuario puede consultar los permisos de su propio rol.

**Panel.** Resumen de usuarios, recursos, políticas, dispositivos, reglas y las últimas decisiones (estas solo para Administrador y Auditor).

**Recursos.** Lista solo los recursos que el motor permite consultar a la identidad actual. El Administrador registra recursos; Profesor y Técnico pueden modificar los suyos.

**Políticas.** Las doce políticas del motor en su orden de evaluación y la matriz RBAC. El Administrador puede deshabilitar las políticas no fijas; cada cambio queda como alerta crítica.

**Solicitudes.** Simula una solicitud (recurso, operación y contexto: equipo de origen y si es confiable). Muestra la decisión, la regla que la provocó y la traza de cada comprobación. El reloj de simulación desplaza la hora de toda la plataforma para probar los horarios.

**Dispositivos IoT.** Muestra las cerraduras, sensores y la cámara. Elige un dispositivo y una operación (por ejemplo, abrir cerradura) y envía la solicitud. También se puede probar una operación que inicia el propio dispositivo. El Administrador puede cambiar los permisos y el estado de cada dispositivo.

**Red y ACL.** Muestra el diagrama de la red y las reglas en el orden en que se revisan. En el simulador eliges origen, destino, protocolo y puerto, y la aplicación indica si la comunicación se permite y qué regla lo decidió. Los botones de condiciones prueban los casos más comunes. Solo el Administrador puede activar, desactivar o agregar reglas.

**Auditoría.** Disponible para Administrador y Auditor. Lista todo lo que pasó en la plataforma, con filtros por usuario, fecha, recurso, resultado, severidad y tipo. Se puede exportar en CSV o JSON. Los registros no se pueden editar ni borrar, y el botón Verificar integridad comprueba que nadie los haya alterado.

**Pruebas.** Ejecuta los casos de prueba y muestra el resultado de cada uno. No modifica los datos de la sesión. *Verificar entorno* comprueba HTTPS, cabeceras de seguridad y Entra ID en la versión publicada.

Cada solicitud muestra si fue PERMITIDO o DENEGADO, el motivo, la regla aplicada y el número de evento que quedó en la auditoría.

## Otras opciones

- **Mostrar controles restringidos** (abajo de la página): muestra los formularios de administración a cualquier rol. Sirve para comprobar que, aunque alguien vea el botón, la acción se rechaza si no tiene permiso.
- **Restablecer datos de demostración**: borra lo guardado en el navegador y regresa todo al estado inicial.

## Notas

- Los datos se guardan en el navegador (localStorage). Cada navegador tiene su propia copia y se pierde si se borran los datos del sitio.
- Las validaciones se hacen en el navegador. Para un uso real, las decisiones de acceso y la bitácora deben pasar a un servidor.
- En local el inicio de sesión es simulado. En Azure, Entra ID autentica a la persona, pero la identidad de la aplicación (el rol) se sigue eligiendo de la lista de prueba. En producción, el vínculo entre la cuenta de Entra ID y el usuario de la aplicación debe resolverse en un servidor.

## Estructura

```
index.html                 Página principal
css/styles.css             Estilos
js/core/                   Sesión, permisos por rol, Entra ID (entra.js), verificación del entorno y utilidades
js/data/seed.js            Datos de prueba (usuarios, dispositivos, red y reglas)
js/modules/identity.js     Usuarios y roles
js/modules/engine.js       Motor de autorización y catálogo de políticas
js/modules/resources.js    Recursos protegidos
js/modules/iot.js          Dispositivos IoT
js/modules/network.js      Red y reglas ACL
js/modules/audit.js        Auditoría
js/tests/cases.js          Casos de prueba
js/ui/app.js               Interfaz
tests/run-tests.mjs        Ejecuta las pruebas desde la terminal
staticwebapp.config.json   Configuración para Azure Static Web Apps
docs/GUIA_AZURE.md         Guía de despliegue, IAM, costos y limpieza
docs/PLAN_DE_PRUEBAS.md    Plan de pruebas y resultados
docs/evidencias/           Capturas usadas en el reporte
```
