# Guía: Alpine Linux (64-bit) en Asus T100TA (UEFI 32-bit) + Webmin

Guía de los pasos que **sí funcionaron** para instalar Alpine Linux de 64 bits
en el Asus T100TA (que tiene firmware UEFI de 32 bits pero CPU de 64 bits),
dejando el sistema arrancando directo desde el disco interno (sin USB), y
con Webmin como panel de administración web.

---

## 1. Preparar la USB booteable (desde Windows con Rufus)

1. Descargar dos ISOs de Alpine (misma versión, ej. 3.24):
   - **Alpine Standard x86_64** (64 bits) — el sistema a instalar
   - **Alpine Standard x86** (32 bits) — solo para sacar el bootloader

2. **No usar Rufus en modo DD/imagen.** En su lugar, formatear la USB en
   **FAT32** normal desde el Explorador de Windows.

3. Con **7-Zip**, abrir el ISO de 64 bits y **extraer todo su contenido**
   a la raíz de la USB.

4. Con 7-Zip, abrir el ISO de 32 bits, navegar a `EFI\BOOT\` y extraer
   `bootia32.efi` (y `grubia32.efi` si existe) directo a la carpeta
   `EFI\BOOT\` de la USB — **sin borrar** el `bootx64.efi` que ya está ahí.

5. Resultado esperado en `EFI\BOOT\` de la USB: `bootia32.efi` y
   `bootx64.efi` juntos. Esto permite que el firmware de 32 bits del
   tablet arranque automáticamente `bootia32.efi`, que carga un sistema
   de 64 bits completo.

---

## 2. Bootear el tablet desde la USB

1. Conectar la USB (con adaptador OTG si hace falta).
2. Encender entrando al boot menu del firmware y seleccionar la USB.
3. Debe cargar el prompt de Alpine: `localhost login:` → usuario `root`
   (sin contraseña).

---

## 3. Activar red y configurar repositorios

```sh
ip addr show
# si no hay IP:
ip link set wlan0 up
udhcpc -i wlan0
# o si es WiFi con contraseña:
setup-interfaces
```

Revisar el repo activo (el live USB por defecto solo usa el ISO local):

```sh
cat /etc/apk/repositories
```

Si muestra algo como `/media/usb/apks`, correr:

```sh
setup-apkrepos
```

o manualmente:

```sh
cat > /etc/apk/repositories << 'EOF'
https://dl-cdn.alpinelinux.org/alpine/v3.24/main
https://dl-cdn.alpinelinux.org/alpine/v3.24/community
EOF
apk update
```

---

## 4. Identificar el disco interno

```sh
lsblk
```

En el T100TA el disco interno eMMC aparece como `/dev/mmcblk2` (puede
variar; ignorar las particiones `boot0`, `boot1`, `rpmb` que son áreas
especiales de hardware del propio chip, no se tocan).

---

## 5. Particionar el disco con sfdisk

`parted` no viene en el ISO base y `fdisk` de busybox tiene un menú
reducido — usar `sfdisk` (viene incluido):

```sh
echo -e "label: gpt\n,300M,U\n,,L" | sfdisk /dev/mmcblk2
sfdisk -l /dev/mmcblk2   # verificar: p1 ~300M EFI System, p2 el resto
```

Si tras particionar no aparecen los nodos `/dev/mmcblk2p1` / `p2`:

```sh
mdev -s
ls -la /dev/mmcblk2p1 /dev/mmcblk2p2
```

---

## 6. Formatear las particiones

```sh
mkfs.vfat -F32 /dev/mmcblk2p1
apk add e2fsprogs        # trae mkfs.ext4, no viene por defecto
mkfs.ext4 /dev/mmcblk2p2
```

---

## 7. Montar e instalar el sistema base

```sh
mkdir -p /mnt
mount /dev/mmcblk2p2 /mnt
mkdir -p /mnt/boot/efi
mount /dev/mmcblk2p1 /mnt/boot/efi

setup-alpine
```

- Cuando pregunte por **disco/particionado**: responder `none` (ya se
  hizo manualmente).
- **Enter where to store configs**: `none`.
- **IPv4 address**: `dhcp`.
- **Enter apk cache directory**: `none` / Enter (default).
- Completar el resto normal (teclado, hostname, zona horaria, usuario,
  contraseña root).

Si no deja avanzar sin elegir disco:

```sh
setup-disk -m sys /mnt
```

---

## 8. Chroot y la parte crítica: GRUB de 32 bits

```sh
mount --bind /dev /mnt/dev
mount --bind /proc /mnt/proc
mount --bind /sys /mnt/sys
chroot /mnt /bin/sh

cat > /etc/apk/repositories << 'EOF'
https://dl-cdn.alpinelinux.org/alpine/v3.24/main
https://dl-cdn.alpinelinux.org/alpine/v3.24/community
EOF
apk update
apk add grub grub-efi
```

**Problema conocido:** el paquete `grub-efi` instalado dentro de un
chroot x86_64 solo trae módulos para `x86_64-efi`, no para
`i386-efi` (el que necesita el firmware del tablet). Solución —
descargar el paquete de 32 bits y copiar solo sus módulos:

```sh
cd /tmp
wget https://dl-cdn.alpinelinux.org/alpine/v3.24/main/x86/grub-efi-2.14-r0.apk
mkdir grubextract
tar -xzf grub-efi-2.14-r0.apk -C grubextract
cp -r grubextract/usr/lib/grub/i386-efi /usr/lib/grub/
```

Ahora sí instalar GRUB para la plataforma correcta:

```sh
grub-install --target=i386-efi --efi-directory=/boot/efi \
  --boot-directory=/boot --removable
```

`--removable` es clave: escribe en la ruta fallback
`EFI/BOOT/BOOTIA32.EFI`, que todo firmware UEFI escanea automáticamente
sin necesitar entradas NVRAM (el firmware del T100TA no las maneja bien).

Generar la configuración:

```sh
grub-mkconfig -o /boot/grub/grub.cfg
grep -E "linux|initrd" /boot/grub/grub.cfg
```

**Verificar que las líneas usen `linux` / `initrd`, NO
`linuxefi` / `initrdefi`** — el módulo `linux` de GRUB puede cargar un
kernel de 64 bits desde una plataforma i386-efi sin problema; el modo
`linuxefi` depende del EFI stub y falla en este firmware. Si aparece
con "efi", corregir a mano con `vi /boot/grub/grub.cfg`.

---

## 9. Regenerar el initramfs con la versión correcta del kernel

```sh
ls /lib/modules/          # confirmar la versión exacta instalada
mkinitfs <version-mostrada>   # ej: mkinitfs 6.18.38-0-lts
```

---

## 10. Salir, desmontar y reiniciar

```sh
exit
umount /mnt/dev
umount /mnt/proc
umount /mnt/sys
umount /mnt/boot/efi
umount /mnt
reboot
```

**Sacar la USB físicamente** en cuanto la pantalla empiece a apagarse
para reiniciar. El tablet debe arrancar directo desde el disco interno.

---

## 11. Instalar Webmin (panel web de administración)

Ya con el sistema arrancando desde el disco interno, por SSH:

```sh
apk add perl perl-net-ssleay perl-io-socket-ssl perl-io-tty \
  openssl bash shadow wget curl tar gzip findutils shared-mime-info unzip

cd /opt
wget https://prdownloads.sourceforge.net/webadmin/webmin-2.651.tar.gz
tar -xvf webmin-2.651.tar.gz
rm webmin-2.651.tar.gz
mv webmin-2.651 webmin
chown -R root:wheel webmin

cd webmin
./setup.sh
```

Responder el asistente:
- Config directory → Enter (`/etc/webmin`)
- Log directory → `/var/log/webmin`
- Perl path → Enter
- Operating system → **83** (Gentoo Linux) o **118** (Generic Linux)
- Puerto → Enter (10000)
- Usuario → `admin` (o `root`)
- Contraseña → definir una
- SSL → `y`
- Inicio automático → `y`

Habilitar en el arranque del sistema:

```sh
rc-update add webmin default
```

**Nota:** usar el tarball **full** (no el "minimal"), ya que el full
trae todos los módulos estándar y el tema visual moderno
(Authentic Theme) desde el inicio.

---

## 12. Acceder al panel

Desde el navegador de otro equipo en la misma red:

```
https://<IP-DEL-TABLET>:10000
```

Aceptar la advertencia de certificado autofirmado. Login con el
usuario/contraseña definidos en el setup.

### Ajuste opcional: mover el directorio temporal fuera de tmpfs

Si aparece el aviso de que `/tmp` es RAM y puede ser pequeño:

```sh
mkdir -p /var/webmin/tmp
chmod 700 /var/webmin/tmp
```

Luego en **Webmin Configuration → Advanced Options**, cambiar el
directorio temporal a `/var/webmin/tmp`, guardar y:

```sh
/etc/webmin/stop
/etc/webmin/start
```

---

## Resumen de por qué falló el primer intento

El primer intento copió el `bootia32.efi` a mano a la carpeta EFI sin
generar un `core.img` con `grub-install` real — ese archivo suelto no
tenía embebido el prefix/UUID para encontrar `/boot/grub`, por eso caía
a `grub rescue>`. La solución fue siempre correr `grub-install` de
verdad **dentro del chroot**, con los módulos correctos de `i386-efi` y
la opción `--removable`.
