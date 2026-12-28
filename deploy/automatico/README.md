# Publicación automática de la feria

El flujo [feria.yml](../../.github/workflows/feria.yml) prueba la revisión en GitHub. El servidor consulta el repositorio público cada 90 segundos. Solo instala el SHA de `main` con el trabajo `verificar` exitoso y el trabajo `publicar` en curso en la misma ejecución. La consulta se repite antes del cambio. El servidor conserva las claves y los datos. GitHub comprueba el sitio por HTTPS.

## Preparación única

1. Reservar una cuenta Linux exclusiva sin acceso administrativo, habilitar su gestor de servicios de usuario al iniciar el host y configurar Docker sin privilegios con Compose. Verificar que `systemctl --user is-active docker` responda `active` y que `docker info` indique `rootless`. Instalar Git, Python 3, Bash, tar, curl y flock. Permitir acceso HTTPS saliente al dominio, a GitHub y su API pública y a los registros de las dependencias.
2. En GitHub crear el entorno `feria-produccion` y limitar las ramas de despliegue a `main`. Conservar los permisos de Actions en lectura. El proceso no necesita una clave SSH, token de escritura ni runner de GitHub en el servidor. Restringir quién puede cambiar `main`, ya que ese código se ejecutará con los permisos del servicio.
3. En la cuenta del servicio, clonar `https://github.com/7-cats/tuCliente.git` en `$HOME/tuCliente` con el commit de entrega aprobado. Reservar ese clon al servicio. Verificar que `git status --porcelain` esté vacío. Preparar `$HOME/feria/config` una sola vez como indica el [paso 2 de la guía](../../docs/despliegue-feria.md). Conservar las claves y las copias fuera del clon.
4. Instalar el controlador y las unidades desde la revisión aprobada. Estos tres archivos se mantienen separados del clon para que el controlador que valida un cambio siga siendo el instalado por el operador. Repetir la instalación si se aprueba un cambio del propio controlador o sus unidades.

```bash
set -euo pipefail
cd "$HOME/tuCliente"
export FERIA_ROOT="$HOME/feria"
bash deploy/operar.sh validar
python3 -B -m unittest discover -s deploy/automatico -p 'test_*.py'
install -d -m 700 "$HOME/.config/systemd/user"
install -m 600 deploy/automatico/revisar.py "$FERIA_ROOT/revisar.py"
install -m 600 deploy/automatico/tucliente-deploy.{service,timer} "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now tucliente-deploy.timer
systemctl --user list-timers --all tucliente-deploy.timer
```

## Primer cambio de la demo estática

Coordinar con el operador que controla el puerto de ingreso. Mantener la demo en servicio hasta que el log indique **Servicios internos listos** tras restaurar la copia de prueba. Entonces liberar el puerto deteniendo solo el contenedor estático de TuCliente. El servicio espera hasta diez minutos antes de iniciar la web. Conservar la imagen y los archivos del sitio anterior para volver a activarlo si hace falta. Si se volvió temporalmente a la demo, aplicar el mismo procedimiento para retomar la feria.

```bash
journalctl --user -u tucliente-deploy.service -f
```

En cada publicación verificar `$HOME/feria/actual` y la respuesta pública según el [paso 3 de la guía](../../docs/despliegue-feria.md). Si existe `pendiente`, el temporizador frena nuevas activaciones. Consultar la recuperación del paso 4. Si el repositorio pasa a privado, la lectura pública dejará de funcionar y habrá que configurar un mecanismo de lectura restringida antes de la siguiente publicación.
