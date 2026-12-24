# tuCliente en Android e iOS

Los proyectos de Capacitor 8.7.1 empaquetan la interfaz React de `build:piloto`. La app abre la billetera, la caja o el panel de administración según la clave. Para consultar saldos, registrar movimientos y cargar el mapa necesita conexión. La cuenta y los datos pertenecen al mismo servidor que usa la web.

## Probar con un teléfono en la red de caja

1. Prepará los accesos del piloto según el [README](../README.md#probar-el-portal-del-local-y-la-billetera). En la computadora que sirve el piloto, usá una red privada y habilitá el puerto 4174 para esa red.
2. En PowerShell, indicá la interfaz de escucha y arrancá el piloto.

   ```powershell
   $env:HOST = '0.0.0.0'
   npm run piloto
   ```

3. En la app de prueba, elegí **Configurar servidor**. Ingresá la dirección de la computadora con el puerto 4174 y elegí **Guardar servidor**. Un ejemplo sería `http://192.168.1.10:4174`. En el emulador Android, `http://10.0.2.2:4174` llega al servidor de la computadora. Usá la IP real de la computadora para un teléfono físico.
4. Ingresá con la clave del participante. La app guarda la dirección elegida y usa la cookie de sesión del servidor en el almacenamiento nativo. Para cambiar de servidor, cerrá sesión, abrí **Servidor** y guardá la nueva dirección. Al hacer el cambio, la app intenta cerrar la sesión anterior y limpia sus cookies locales.
5. En la billetera, abrí **Sumar con QR** para fotografiar el QR de una factura o de la caja, cargar una imagen o pegar el enlace. El teléfono procesa la foto. Los CSV de métricas y liquidaciones se generan en la caché de la app y se pueden guardar o compartir con el menú del sistema.

Las compilaciones de prueba aceptan HTTPS y permiten HTTP en direcciones privadas, de bucle local o con nombre `.local`. Usá datos de prueba en la red local. La distribución para usuarios reales requiere una API HTTPS.

## Generar el APK de Android

Se necesita Node.js 22 o posterior, JDK 21 y Android SDK 36. Configurá `JAVA_HOME` con el directorio del JDK y `ANDROID_HOME` con el directorio del SDK. Ejecutá desde la raíz del repositorio.

```sh
npm ci
npm run movil:android
```

El comando compila el piloto, sincroniza las dependencias nativas y genera [app-debug.apk](../android/app/build/outputs/apk/debug/app-debug.apk) con la firma local de desarrollo. Funciona desde Android 7.0 (API 24). Para instalarlo en un emulador o teléfono de prueba conectado por ADB, usá `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.

## Preparar iPhone o iPad

La app requiere iOS 15 o posterior. Con una Mac y Xcode compatible con [Capacitor 8](https://capacitorjs.com/docs/v8/getting-started/environment-setup), ejecutá desde la raíz del repositorio.

```sh
npm ci
npm run movil:ios
npx cap open ios
```

Xcode abre `ios/App/App.xcodeproj` y resuelve las dependencias de Swift Package Manager. Elegí el esquema **App**, seleccioná el equipo de firma en **Signing & Capabilities** y ejecutá en simulador o dispositivo. Para leer un código con la cámara probá en un iPhone y aceptá el acceso a la red local cuando corresponda. Windows permite sincronizar el proyecto y revisar los recursos. La compilación y la firma del binario requieren Xcode en macOS.

## Compilación con servidor fijo

Para preparar las dos plataformas para distribución, definí `VITE_PILOTO_API` con el origen HTTPS de la API, sin rutas ni credenciales, y ejecutá `npm run movil:produccion`. La configuración restringe la app a ese servidor y oculta el selector de prueba. Activá `PILOTO_HTTPS=1` en el backend detrás del proxy HTTPS.

El comando sincroniza ambos proyectos. Generá y firmá la versión de distribución con las cuentas de publicación de la organización en Android Studio y Xcode. El identificador configurado es `ar.com.sevencats.tucliente`. Cada vez que cambie la interfaz, repetí la sincronización de la variante que vayas a compilar.
