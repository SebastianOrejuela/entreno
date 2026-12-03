# Entreno

App personal de entrenamiento para Android. Convierte las rutinas que manda el instructor (capturas de pantalla) en un plan claro: sesión guiada ejercicio por ejercicio, cronómetros de descanso, alternativas cuando falta equipo, guía de esfuerzo sin pulsómetro y registro de pesos.

## Instalar o actualizar

Desde el celular, descarga **[Entreno.apk](https://github.com/SebastianOrejuela/entreno/releases/latest/download/Entreno.apk)** y ábrelo. La primera vez Android pide permitir "instalar apps desconocidas" para el navegador.

## Cómo llegan las rutinas

Cada rutina es un archivo en `www/rutinas/` más su entrada en `www/rutinas/index.json`. La app los descarga sola al abrirse: no hace falta reinstalar por cada rutina. Solo los cambios de la app (en `www/` fuera de `rutinas/`) generan un APK nuevo.

## Estructura

- `www/` — la app (HTML, CSS y JavaScript, sin compilador).
- `www/rutinas/` — rutinas e imágenes de ejercicios ([free-exercise-db](https://github.com/yuhonas/free-exercise-db), dominio público).
- `assets/` — ícono y pantalla de inicio.
- `scripts/patch-android.cjs` — ajustes al proyecto Android (permisos, pantalla encendida, colores, firma).
- `.github/workflows/compilar-apk.yml` — compila y publica el APK con Capacitor.

El diseño sigue la marca «Comentario //»; los tokens están en `www/styles.css`.
