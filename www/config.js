// Dirección pública de donde la app descarga las rutinas nuevas.
// Se llena al crear el repositorio en GitHub. Vacío = solo usa las rutinas incluidas en la app.
window.ENTRENO_CONFIG = {
  remoteBase: "https://raw.githubusercontent.com/SebastianOrejuela/entreno/main/www/rutinas/",
  // Repositorio privado donde se guarda el respaldo automático (dueño/nombre).
  // El token de acceso NO va aquí: se pega en la app, en Ajustes → Respaldo, y solo vive en el celular.
  backupRepo: "SebastianOrejuela/entreno-respaldo"
};
