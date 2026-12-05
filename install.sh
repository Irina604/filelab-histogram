#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo 'Запустите скрипт через sudo: sudo bash install.sh' >&2
  exit 1
fi

# 1. Создаем пользователя filelab
if ! id filelab >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/filelab --shell /usr/sbin/nologin filelab
fi

# 2. Создаем каталоги
install -d -m 755 -o root -g root /opt/filelab
install -d -m 755 -o root -g root /var/www/filelab
install -d -m 750 -o filelab -g filelab /var/lib/filelab
install -d -m 750 -o filelab -g filelab /var/lib/filelab/db


# 3. Копируем код
cp -r /home/irina/demo/server.mjs /home/irina/demo/worker.mjs /home/irina/demo/package.json /home/irina/demo/package-lock.json /opt/filelab/
cp -r /home/irina/demo/lib /opt/filelab/
cp -r /home/irina/filelab-hist/lib/* /opt/filelab/lib/
cp -r /home/irina/demo/public/* /var/www/filelab/ 2>/dev/null || true

# 4. Устанавливаем зависимости на чистой машине
cd /opt/filelab
npm ci --omit=dev

# 5. Права (владелец root)
chown -R root:root /opt/filelab /var/www/filelab
chmod -R u+rwX,go+rX,go-w /opt/filelab /var/www/filelab
chown -R filelab:filelab /var/lib/filelab


# 6. Файл с настройками
cat > /etc/filelab.env << 'EOF'
PORT=3000
DATA_DIR=/var/lib/filelab
DB_PATH=/var/lib/filelab/db/filelab.sqlite
EOF

# 7. Версия
echo "1.0.0" > /opt/filelab/VERSION

echo "Файлы установлены."
