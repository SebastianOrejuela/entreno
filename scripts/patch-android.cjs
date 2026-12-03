// Ajustes al proyecto Android generado por Capacitor (se ejecuta en GitHub Actions
// después de "npx cap add android"). Falla con error si algo no se pudo aplicar.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'android', 'app');
const main = path.join(root, 'src', 'main');
const build = process.env.GITHUB_RUN_NUMBER || '1';

function edit(file, fn) {
  const before = fs.readFileSync(file, 'utf8');
  const after = fn(before);
  if (after === before) throw new Error('Sin cambios en ' + file);
  fs.writeFileSync(file, after);
  console.log('ok', path.relative(root, file));
}

// 1. Permisos: avisos, alarmas exactas para el fin del descanso y vibración
edit(path.join(main, 'AndroidManifest.xml'), (s) => {
  const perms = [
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />',
    '<uses-permission android:name="android.permission.USE_EXACT_ALARM" />',
    '<uses-permission android:name="android.permission.VIBRATE" />'
  ].filter((p) => !s.includes(p.match(/name="([^"]+)"/)[1] + '"'));
  return s.replace(/(\s*)<application/, `$1${perms.join('$1')}$1<application`);
});

// 2. Pantalla siempre encendida mientras la app está abierta
function findFile(dir, name) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { const r = findFile(p, name); if (r) return r; }
    else if (f.name === name) return p;
  }
  return null;
}
const activity = findFile(path.join(main, 'java'), 'MainActivity.java');
if (!activity) throw new Error('No encontré MainActivity.java');
edit(activity, (s) => {
  const pkg = s.match(/package\s+([\w.]+);/)[1];
  return `package ${pkg};

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
`;
});

// 3. Colores de la barra de estado
{
  const colorsFile = path.join(main, 'res', 'values', 'colors.xml');
  const want = { colorPrimary: '#0B0B0C', colorPrimaryDark: '#0B0B0C', colorAccent: '#9B272D' };
  let s = fs.existsSync(colorsFile) ? fs.readFileSync(colorsFile, 'utf8') : '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
  for (const [name, val] of Object.entries(want)) {
    const re = new RegExp(`(name="${name}">)[^<]+`);
    s = re.test(s) ? s.replace(re, `$1${val}`) : s.replace('</resources>', `    <color name="${name}">${val}</color>\n</resources>`);
  }
  fs.writeFileSync(colorsFile, s);
  console.log('ok res/values/colors.xml');
}

// 4. Ícono pequeño de la notificación (sello //)
const drawable = path.join(main, 'res', 'drawable');
fs.mkdirSync(drawable, { recursive: true });
fs.writeFileSync(path.join(drawable, 'ic_stat_entreno.xml'), `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="#FFFFFFFF" android:pathData="M9.83,3.11L13.30,4.51L6.68,20.89L3.21,19.49ZM17.32,3.11L20.79,4.51L14.17,20.89L10.70,19.49Z"/>
</vector>
`);
console.log('ok res/drawable/ic_stat_entreno.xml');

// 5. Versión y firma (siempre la misma llave, para actualizar sin desinstalar)
edit(path.join(root, 'build.gradle'), (s) => {
  s = s.replace(/versionCode\s+\d+/, `versionCode ${build}`)
       .replace(/versionName\s+"[^"]*"/, `versionName "1.0.${build}"`);
  s = s.replace(/android\s*\{/, `android {
    signingConfigs {
        release {
            storeFile file("release.p12")
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias "entreno"
            keyPassword System.getenv("KEYSTORE_PASSWORD")
            storeType "pkcs12"
        }
    }`);
  s = s.replace(/(buildTypes\s*\{\s*release\s*\{)/, '$1\n            signingConfig signingConfigs.release');
  if (!s.includes('signingConfig signingConfigs.release')) throw new Error('No pude agregar la firma');
  return s;
});
