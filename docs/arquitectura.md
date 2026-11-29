# Arquitectura de la solución

Versión: 0.3 (adaptación DHT11; hardware, imagen Linux y servidor HTTP aún sin validar)

Este documento describe **cómo** se construye el sistema. El **qué** está en [requerimientos.md](requerimientos.md) y el **para qué** en [descripcion-sistema.md](descripcion-sistema.md). Los contratos entre partes están en [protocolo-uart.md](protocolo-uart.md) e [interfaces.md](interfaces.md).

Los diagramas están en Mermaid y GitHub los muestra directamente.

> **Aplicación:** supervisión de un gabinete documental pequeño para conservación preventiva del papel. El perfil sugerido de **18–22 °C y 35–50 % HR** es editable; ver [criterios-conservacion.md](criterios-conservacion.md). Sin control climático ni validación física todavía.

## 1. Vistas

| Vista | Pregunta que responde | Sección |
|---|---|---|
| Lógica | ¿Qué bloques hay y qué hace cada uno? | §2 |
| Física | ¿Qué hardware hay y cómo se conecta? | §3 |
| Firmware | ¿Cómo está organizado el programa del STM32? | §4 |
| Software Linux | ¿Qué procesos, módulos y archivos hay en la Milk-V? | §5 |
| Comportamiento | ¿Cómo interactúan las partes en el tiempo? | §6 |
| Decisiones | ¿Por qué se eligió cada cosa? | §7 |

## 2. Vista lógica

```mermaid
flowchart LR
    S["Sensor DHT11<br/>temperatura y humedad"] -- DATA --> F
    subgraph F["STM32 · tiempo real"]
        F1[Adquisición y validación]
        F2[Protocolo UART]
        F3[LED y botón]
        F4[Watchdog e instrumentación]
    end
    F <-- "UART · tramas ENV/STA/BTN y SYS/ACK" --> L
    subgraph L["Milk-V Duo S · Linux · envmond"]
        L1[Recepción y validación]
        L2[Registro e historial]
        L3[Alarmas]
        L4[Configuración, bring-up y reset]
        L5[Métricas del sistema]
        L6[Servidor HTTP + JSON]
    end
    L6 <-- "HTTP · Ethernet o USB" --> U[Navegador del usuario]
    F3 --> V[LED en la carcasa]
```

**Regla de reparto.** Lo que depende del tiempo real o del hardware vive en el STM32 y sigue funcionando sin Linux (RF-06). Lo que necesita almacenamiento, red o interfaz gráfica vive en Linux. El STM32 no guarda configuración: toda la configuración está en Linux, así el factory reset solo tiene que borrar archivos en un lugar.

| Bloque | Dueño | Requerimientos |
|---|---|---|
| Adquisición y validación | Andrew | RF-01 a RF-05 |
| UART en STM32 y enlace físico | Andrew | RF-10, RF-11 |
| UART en Linux, parser, secuencia y latido `SYS` | Mateo | RF-10 a RF-13 |
| LED, botón, watchdog, instrumentación del STM32 | Andrew | RF-05, RF-07, RF-31, RF-50, RF-51, RF-54 |
| Servicio Linux, historial, configuración, HTTP/API y supervisión | Mateo | RF-20 a RF-25, RF-40 a RF-44 |
| Páginas de bring-up y ajustes | Mateo | RF-32, RF-41, RF-42 |
| Dashboard, historial y página de diagnóstico | Juan Fernando | RF-30, RF-60 a RF-64 |
| Pulsador físico, solicitud de reset y LED | Andrew | RF-31, RF-50, RF-51, RF-54 |
| Alarmas y recuperación del factory reset en Linux | Mateo | RF-23, RF-24, RF-52, RF-53 |
| Métricas del sistema y página de diagnóstico | Juan Fernando | RF-60 a RF-64 |

## 3. Vista física

```mermaid
flowchart LR
    PSU["Fuente USB 5 V"] --> DUO
    PSU --> NUC
    subgraph DUO["Milk-V Duo S"]
        J3["Conector J3 · 3,3 V"]
        ETH["RJ45 100 Mbps"]
        SD["microSD"]
    end
    subgraph NUC["NUCLEO-L432KC / L412KB"]
        U1["USART1"]
        DATA["GPIO PB5 / D11"]
        GPIO["GPIO"]
    end
    J3 -- "TX Duo → RX STM32 (PA10)" --> U1
    U1 -- "TX STM32 (PA9) → RX Duo" --> J3
    J3 --- GND((GND común)) --- NUC
    DATA -- "DATA, 3V3, GND" --> DHT["DHT11"]
    GPIO --> LEDV["LED verde"]
    GPIO --> LEDR["LED rojo"]
    BTN["Pulsador"] --> GPIO
    ETH --- RED["Router o PC"]
```

### Asignación de pines (propuesta, se confirma en PI-01 y PI-02)

| Señal | NUCLEO-L432KC / L412KB | Milk-V Duo S | Nota |
|---|---|---|---|
| UART STM32 TX → Linux RX | PA9 (D1), USART1 | Candidata UART2 RX, B12/J3 pin 13 | No usar UART0 del J3 (pines 8 y 10): es la consola de Linux |
| UART Linux TX → STM32 RX | PA10 (D0), USART1 | Candidata UART2 TX, B11/J3 pin 11 | La USART2 del NUCLEO va al ST-LINK (puerto virtual) y queda para depuración |
| GND | GND | J3 pin 6 | Revisar la versión de la placa: el pin 9 es GPIO en v1.1 y GND desde v1.2 |
| DHT11 DATA | PB5 (D11), GPIO open-drain | — | Pull-up de 4,7 kΩ a 3,3 V; verificar revisión del módulo |
| LED verde | PB3/D13 (LD3 de placa) | — | Resistencia en serie según el LED |
| LED rojo | PB0/D3 (LED externo) | — | |
| Botón de reset | PA12/D2 (pulsador externo con pull-up) | — | Activo en bajo, antirrebote por software |

Los pines del NUCLEO se contrastaron con el manual UM1956; comprobar puentes de soldadura/pines GPIO (ver firmware/README.md) y continuidad antes de cablear. El pulsador NRST no es el pulsador de factory reset. La selección UART2 de la Milk-V es solo candidata hasta comprobar DT, pinmux y loopback. Las alimentaciones de las dos placas **no** se unen; solo se comparte GND.

## 4. Firmware del STM32

Lazo principal cooperativo (*superloop*) sin RTOS, con una base de tiempo de 1 ms (SysTick). Cada tarea revisa si le toca y retorna; las operaciones GPIO de DHT11 y UART tienen tiempos de espera acotados. No se espera indefinidamente a Linux ni a la conversión del sensor.

```mermaid
flowchart TB
    START([Arranque]) --> INIT["Reloj, GPIO, DWT, USART1,<br/>leer RCC_CSR, rellenar pila, IWDG"]
    INIT --> LOOP{Lazo principal}
    LOOP --> T1["sensor_tarea · cada 3 s<br/>pulso de inicio → temporizar 40 bits → validar checksum"]
    LOOP --> T2["uart_rx_tarea · siempre<br/>bytes del búfer circular → parser → SYS / ACK"]
    LOOP --> T3["boton_tarea · cada 10 ms<br/>antirrebote y conteo de 10 s"]
    LOOP --> T4["leds_tarea · cada 10 ms<br/>patrón del estado de mayor prioridad"]
    LOOP --> T5["tx_tarea · ENV cada 3 s (1 s sintético), STA cada 10 s, BTN"]
    LOOP --> T6["instrumentación<br/>medir duración del lazo"]
    LOOP --> WD["Refrescar IWDG"]
```

| Decisión | Motivo |
|---|---|
| Recepción UART por interrupción a un búfer circular | Permite recibir `SYS` aunque el lazo esté ocupado leyendo el sensor; verificar pérdida y temporización en hardware |
| Transmisión HAL síncrona con plazo máximo de 20 ms | Una trama de 33 bytes tarda ~2,9 ms a 115200 baudios; se evita transmitir STA/BTN durante el pulso de inicio del DHT11. Migrar a interrupción/DMA solo si las medidas de lazo lo requieren |
| DHT11 con pulso de inicio no bloqueante (20 ms) y captura de microsegundos acotada | El bus es sensible a la temporización; mantener el intervalo entre adquisiciones y acotar cada espera de flanco |
| IWDG de ~4 s refrescado solo en el lazo | Si cualquier tarea se cuelga, el lazo deja de refrescar y el STM32 se reinicia (RF-05) |
| Lógica pura separada de la HAL (`dht11`, `env_protocol`, `env_control`) | Se prueba en el PC con C y assert (PU-01, PU-02, PU-03, PU-10) |

## 5. Software en la Milk-V

### Procesos

Un único proceso propio, `envmond`, escrito en C, con servidor HTTP embebido. **Biblioteca HTTP: CivetWeb** (licencia MIT, compatible con GPL-3.0), vendorizada como fuente en el commit `3309a6ca` y compilada sin SSL, CGI, Lua ni WebSocket (decisión de Mateo; integrada en la Fase C, ver D4).

`envmond` tiene **un hilo de servicio + hilos HTTP de CivetWeb con mutex** (decisión de Mateo, 2026-11-27):

- El **hilo de servicio** ejecuta un lazo `poll()`: lee la UART sin bloquear, atiende `SIGTERM`/`SIGINT` por `signalfd` y cumple los temporizadores de 1 s (`SYS`) y del intervalo de registro. Es el **único dueño** de la UART, la alarma, el historial, la configuración y el reset.
- CivetWeb crea sus propios hilos (uno de escucha y el mínimo de trabajadores, `num_threads` 1 o 2). Sus manejadores **solo** leen una instantánea del estado o piden aplicar una configuración; ambas operaciones pasan por un mutex que se mantiene muy poco tiempo (copiar una estructura o dejar una petición). Ningún manejador escribe archivos ni toca la UART.
- Se descartó **un servidor HTTP mínimo propio dentro de `poll`** (mantendría un solo hilo, pero agrega código HTTP propio que habría que probar y defender en seguridad) y **Mongoose** (sí se integra en un lazo propio, pero su licencia GPLv2/comercial plantea dudas de compatibilidad con la GPL-3.0 del repositorio). CivetWeb no se integra en un `poll` ajeno: por eso se acepta el mutex.

```mermaid
flowchart LR
    subgraph envmond["envmond (un proceso, un hilo)"]
        direction TB
        EV["Lazo de eventos"]
        UART[uart] --> PARSER[parser]
        PARSER --> ESTADO[(Estado en memoria)]
        ESTADO --> LOGGER[logger]
        ESTADO --> ALARM[alarm]
        ALARM --> UARTTX["uart: enviar SYS"]
        CONFIG[config] --> ALARM
        RESET[reset] --> CONFIG
        METRICS[metrics] --> HTTP
        ESTADO --> HTTP[http + páginas]
        HTTP --> CONFIG
        EV -.-> UART
        EV -.-> HTTP
        EV -.-> LOGGER
    end
    PROC["/proc, /sys"] --> METRICS
    LOGGER --> CSV["/var/lib/envmon/*.csv"]
    CONFIG <--> CFG["/etc/envmon/config"]
```

| Módulo | Dueño | Prueba unitaria |
|---|---|---|
| `uart`, `parser`, `alarm`, `reset` | Mateo | PU-04, PU-05, PU-06, PU-12, PU-13 |
| `config`, `logger`, `http`/API y páginas de bring-up/ajustes | Mateo | PU-07, PU-09, PU-11, PU-14, PU-15 |
| `metrics` y páginas de consulta y diagnóstico | Juan Fernando | PU-08, PI-08, PI-10 |

### Archivos en la Milk-V

| Ruta | Contenido | Dónde vive | Lo borra el factory reset |
|---|---|---|---|
| `/usr/bin/envmond` | Binario del servicio | microSD | No |
| `/usr/share/envmon/www/` | Páginas web estáticas | microSD | No |
| `/lib/systemd/system/envmond.service` (+ `sysusers.d`, `tmpfiles.d`) | Arranque automático y reinicio tras caída de `envmond` con `Restart=always` (RF-20) | microSD | No |
| `/etc/envmon/config` | Configuración del bring-up | microSD | Sí, durante el reset |
| `/etc/envmon/reset.pending` | Marcador durable de restablecimiento pendiente | microSD | Se elimina al finalizar el reset |
| `/var/lib/envmon/AAAA-MM-DD.csv` | Historial agregado | microSD | Sí |

La imagen oficial de la Duo S está basada en Buildroot y puede usar `init` de BusyBox en lugar de systemd. En el montaje anterior uCuPViewer, la placa real usaba Debian forky/sid, kernel 5.10.4-20240527-2+, arquitectura riscv64 y systemd; [evidencia del 5 de noviembre](https://github.com/anhenaobe/uCuPViewer/blob/737c89fece8e1244e8d76db4acdbf6a78dbf1f58/docs/debug/milkv_usb_diagnostico.md). **Supervisor elegido: systemd** (decisión de Mateo), con `Restart=always`, `RestartSec=1`, usuario `envmon` y `ProtectSystem=strict`; ver `linux/systemd/`. Confirmar en PI-01 que la imagen instalada sigue usando systemd; PI-07 verifica el reinicio tras `kill -9`. El estado actual vive en memoria de `envmond` y se expone directamente por HTTP/JSON; no se duplica cada segundo en un archivo de `/run`.

### Compilación

| Objetivo | Comando previsto | Para qué |
|---|---|---|
| Duo S (RISC-V) | `make` con el toolchain del SDK de Milk-V | Binario que se copia a la placa |
| Host (x86) | `make host` | Correr el servicio en el PC con un puerto serie virtual (`socat`) y Valgrind |
| Pruebas | `make test` | Pruebas unitarias (Unity o CMocka) |
| Firmware | PlatformIO o STM32CubeIDE + `arm-none-eabi-size` | Binario del STM32 y verificación de tamaño (RNF-13) |

## 6. Comportamiento

### 6.1 Estados del sistema

```mermaid
stateDiagram-v2
    [*] --> Arranque
    Arranque --> FactoryReset: existe reset.pending (reanudar)
    Arranque --> BringUp: no existe config ni reset.pending
    Arranque --> Normal: config válida, sin reset.pending
    BringUp --> Normal: formulario guardado (≤ 5 s)
    Normal --> Alarma: 5 lecturas fuera de rango
    Alarma --> Normal: vuelve al rango con histéresis
    Normal --> FactoryReset: botón 10 s
    Alarma --> FactoryReset: botón 10 s
    FactoryReset --> BringUp: registros y configuración borrados (≤ 30 s)
```

### 6.2 Funcionamiento normal (ENV cada 3 s; SYS cada 1 s)

```mermaid
sequenceDiagram
    participant S as DHT11
    participant M as STM32
    participant L as envmond
    participant W as Navegador
    M->>S: pulso LOW de inicio (DATA)
    Note over M: liberar línea, temporizar pulsos
    S-->>M: 40 bits + validación de suma
    M->>L: $ENV,seq,temp,hr,estado*CS
    L->>L: validar, actualizar estado, evaluar alarma
    L->>M: $SYS,1*CS (latido)
    M->>M: LED verde fijo
    W->>L: GET /api/estado (cada 1–2 s)
    L-->>W: JSON con la medición
```

### 6.3 Bring-up

```mermaid
sequenceDiagram
    participant A as Administrador
    participant W as Navegador
    participant L as envmond
    participant M as STM32
    L->>L: no existe /etc/envmon/config
    L->>M: $SYS,0 (cada 1 s)
    M->>M: LED verde a 1 Hz
    A->>W: abre la dirección de la etiqueta
    W->>L: GET /
    L-->>W: formulario de configuración
    A->>W: completa y pulsa Guardar
    W->>L: POST /api/bringup
    L->>L: validar → archivo temporal → fsync → rename → fsync directorio
    L-->>W: OK, redirige al inicio
    L->>M: $SYS,1
    M->>M: LED verde fijo
```

### 6.4 Factory reset

```mermaid
sequenceDiagram
    participant U as Usuario
    participant M as STM32
    participant L as envmond
    U->>M: mantiene el botón
    M->>M: LED a 5 Hz
    Note over M: 10 s sostenido
    M->>L: $BTN,RST
    L->>L: persistir reset.pending y fsync
    L->>M: $ACK,RST
    L->>M: $SYS,3
    L->>L: borrar historial (repetible)
    L->>L: borrar config y sincronizar directorio
    L->>L: retirar reset.pending al terminar
    L->>M: $SYS,0
    M->>M: LED verde a 1 Hz (bring-up)
    Note over M,L: Sin marcador durable, Linux no envía ACK.<br/>Tras 5 intentos sin ACK, STM32 indica el error.
```

**Recuperación tras apagado:** si existe `/etc/envmon/reset.pending`, `envmond` completa el borrado idempotente antes de habilitar la interfaz web. Si el apagado ocurrió antes de que el marcador fuera durable, permanece la configuración anterior. La recuperación debe validarse con la microSD y la imagen Linux utilizadas; no protege frente a daños físicos o corrupción del sistema de archivos.

### 6.5 Linux no responde

```mermaid
sequenceDiagram
    participant M as STM32
    participant L as envmond
    L--xM: (sin $SYS durante 5 s)
    M->>M: LED "sin Linux"
    loop cada 3 s
        M->>L: $ENV (sigue midiendo y transmitiendo, RF-06)
    end
    Note over L: un supervisor probado reinicia envmond
    L->>M: $SYS,1
    M->>M: vuelve el patrón normal
```

## 7. Decisiones de arquitectura

| # | Decisión | Alternativas descartadas | Motivo | Estado |
|---|---|---|---|---|
| D1 | UART entre placas | SPI, I²C | En el reto anterior el SPI de la Milk-V no estuvo disponible; la UART se depura con cualquier terminal y basta para las tramas previstas (incluido ensayo a 1 Hz) | Decidida |
| D2 | Protocolo de texto con checksum XOR | Binario con CRC | Legible en la terminal; 33 bytes/s están muy lejos del límite de 115200 baudios | Decidida |
| D3 | C en el firmware y en Linux | Python, Node | Recomendación del curso: compilado, nativo y con menos recursos (RNF-01, RNF-02) | Decidida |
| D4 | Un proceso: un hilo de servicio (lazo `poll`, dueño único del estado) + hilos HTTP de CivetWeb con un mutex corto | Servicio HTTP separado y CGI; servidor HTTP propio en el lazo; Mongoose | CivetWeb (MIT) es compatible con GPL-3.0 y compila sin SSL, CGI ni Lua, pero usa sus propios hilos; el mutex se limita a copiar una instantánea o dejar una petición de configuración (módulo `puente`). El servidor propio agregaba código HTTP a probar y Mongoose tenía dudas de licencia. **Biblioteca HTTP decidida e integrada en la Fase C:** CivetWeb vendorizado en el commit `3309a6ca` (`linux/third_party/civetweb/VERSION`), `num_threads=2`, puerto 80 con `CAP_NET_BIND_SERVICE`; API en `interfaces.md` §2bis | Decidida (Mateo, 2026-11-27) e integrada (Fase C); compilación aarch64 y memoria en la Raspberry Pi Zero 2 W por comprobar |
| D5 | Botón de reset en el STM32 | Botón en un GPIO de Linux; opción en la web | Funciona aunque la web no responda; evita resets accidentales desde la red | Decidida |
| D6 | Configuración solo en Linux y reset recuperable mediante `reset.pending` | Configuración también en STM32; borrado sin marcador | Permite reanudar el reset tras corte de alimentación, sujeto a ensayos reales (RF-53) | Propuesta, pendiente validar |
| D7 | Estado en RAM dentro de `envmond` e historial persistente por intervalo | Escribir cada medición en microSD o duplicar estado en archivo JSON | Menos E/S y menos componentes que mantener (RNF-08) | Propuesta |
| D8 | Acceso al bring-up por dirección fija | DHCP + buscar la IP en el router | Un usuario no experto no sabe encontrar la IP (RF-46) | Propuesta (red USB o Ethernet directa, se decide en PI-01) |
