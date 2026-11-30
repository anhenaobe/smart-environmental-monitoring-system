# Roles, actividades y aportes

Se actualiza a lo largo del proyecto. Cada integrante registra sus aportes con enlaces a commits, PR o documentos.

## Roles

El equipo tiene **tres integrantes**: Andrew, Mateo y Juan Fernando. No se unió un cuarto integrante, así que sus tareas se repartieron entre los tres (2026-11-19).

| Integrante | Rol | Responsabilidades |
|---|---|---|
| Andrew | **Firmware, hardware e integración física** | Firmware del STM32 (sensor DHT11, UART, validación, LED, botón y watchdog). Bring-up físico de la Milk-V (imagen, consola, red y UART), cableado, alimentación, montaje y pruebas experimentales. Implementa el extremo STM32 del protocolo; no desarrolla `envmond`. |
| Mateo | **Servicio Linux y datos** | Implementa `envmond` en C: UART Linux, parser, latido, alarmas, configuración, reset y recuperación, registros, API HTTP y supervisión del proceso; construye las páginas de bring-up y ajustes y, desde el 2026-11-29, redacta el manual de usuario. Coordina la matriz de verificación y la declaración de IA. |
| Juan Fernando (Fercho) | **Interfaz, instrumentación y producto** | Implementa el dashboard de mediciones e historial y la página de diagnóstico usando la API de Mateo; métricas desde `/proc` y `/sys`; soporte de pruebas en host con `socat`, `make test` y Valgrind cuando proceda. Diseña la carcasa junto con Andrew y prepara video y pruebas de aceptación; el manual de usuario pasó a Mateo el 2026-11-29 por acuerdo del equipo. |

La frontera entre los roles está en [interfaces.md](interfaces.md): mientras esos contratos se respeten, cada uno puede avanzar sin esperar a los demás.

## Regla de verificación

Nadie verifica lo que implementó. Propuesta de verificación cruzada:

| Implementa | Verifica |
|---|---|
| Andrew (firmware y hardware) | Juan Fernando (instrumentos) o Mateo (integración funcional) |
| Mateo (`envmond`, configuración y bring-up web) | Andrew o Juan Fernando |
| Juan Fernando (dashboard, diagnóstico y carcasa) | Andrew o Mateo |
| Andrew + Mateo (integración UART y reset) | Juan Fernando |
| Mateo + Juan Fernando (API y visualización) | Andrew |

Las pruebas de desarrollo propias son válidas, pero la **verificación formal** la realiza alguien que no figure entre sus implementadores.

Participaciones en la matriz (una prueba compartida cuenta para cada implementador; recalculadas el 2026-11-29 tras el traspaso del manual de usuario): Andrew 26 implementaciones y 4 verificaciones; Mateo 32 y 10; Juan Fernando 8 y 39. **Estos conteos no equivalen a horas de trabajo.**

## Registro de actividades

| Fecha | Integrante | Actividad | Evidencia |
|---|---|---|---|
| 2026-11-13 | Andrew | Definición del alcance, protocolo UART, requerimientos, matriz de verificación y estructura del repositorio | Commit `803936e` |
| 2026-11-13 | Andrew | Definición de roles e interfaces entre subsistemas | Commit `a8aea09` |
| 2026-11-13 | Mateo | Propuesta v0.2 de requerimientos, matriz de verificación, descripción y protocolo | PR #1 |
| 2026-11-19 | Mateo | Arquitectura, índice de documentación y propuesta inicial de reparto | PR #2, primer commit |
| 2026-11-19 | Andrew (asistencia de ChatGPT) | Ajuste de roles, verificación y arquitectura tras auditoría de PR #2 | PR #2, commit de seguimiento; revisión humana pendiente |
| 2026-11-26 | Mateo | Parser UART de envmond y pruebas PU-04, PU-05 y PU-06, con asistencia de Claude Code | Rama feat/parser (PR pendiente de verificación por Juan Fernando) |
| 2026-11-27 | Mateo | Fase A de `envmond`: módulos `config`, `alarm` y `logger` y pruebas PU-07, PU-09, PU-11, PU-13, PU-14 y PU-15, con asistencia de Claude Code; guía de estudio `docs/guia-envmond.md` | Rama `feat/envmond-logica` (PR pendiente de verificación por Juan Fernando) |
| 2026-11-27 | Mateo | Reasignación de la verificación formal de Andrew a Juan Fernando en PU-07, PU-09, PU-13, PU-14, PI-07, PI-14 y PB-02, por disponibilidad de Andrew. Se mantiene la regla: nadie verifica lo que implementa (Mateo implementa esas pruebas; Juan Fernando no figura como implementador) | `docs/matriz-verificacion.md`, columna «Verifica» |
| 2026-11-27 | Mateo | Fase B de `envmond`: UART, factory reset recuperable (PU-12), núcleo del servicio, lazo `poll`, unidad systemd e integración en host con `socat`, con asistencia de Claude Code; decisión de arquitectura: un hilo de servicio + hilos HTTP de CivetWeb con mutex | Rama `feat/envmond-servicio` (PR pendiente de verificación por Juan Fernando; depende del PR #9) |
| 2026-11-29 | Mateo | Fase C de `envmond`: servidor HTTP con CivetWeb `3309a6ca` vendorizado, API de `interfaces.md` §2bis (propuesta pendiente de aprobar por Juan Fernando), páginas de bring-up y ajustes, `index.html` provisional, hora del navegador con `CAP_SYS_TIME` y puerto 80, con asistencia de Claude Code | Rama `feat/envmond-web` (PR pendiente de revisión por Juan Fernando) |
| 2026-11-29 | Mateo | Traspaso del manual de usuario de Juan Fernando a Mateo, por acuerdo del equipo, porque Juan Fernando se dedica a otras tareas. En la matriz, PB-05 (bring-up por una persona externa con el manual impreso) pasa a implementación de Mateo; la verificación sigue a cargo de una persona externa, así que la regla se mantiene. Reescritura de `docs/manual-usuario.md` (v0.4) para la Raspberry Pi Zero 2 W, con asistencia de Claude Code; los pasos de red del primer uso quedan «por confirmar» hasta decidir RF-46 con Andrew | `docs/manual-usuario.md`, `docs/matriz-verificacion.md` (PB-05); `docs/uso-ia.md` fila 17 |
