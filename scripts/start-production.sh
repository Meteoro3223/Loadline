#!/bin/sh
# Production startup (P3-T4): apply pending Prisma migrations, then start
# the server. `set -e` means a failed migration stops the boot instead of
# serving traffic against a schema the code does not expect; the platform
# restart policy then surfaces the failure in the logs.
#
# Works in both layouts: the Docker image (api deploy tree at the root) and
# a full repository checkout (apps/api/...), so the same command documented
# in docs/deployment.md runs locally and in production.
set -e

cd "$(dirname "$0")"

if [ -f "dist/server.js" ]; then
  # Docker image layout.
  echo "Applying database migrations..."
  node node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma
  echo "Starting Loadline..."
  exec node dist/server.js
fi

# Repository checkout layout (script lives in scripts/).
cd ..
echo "Applying database migrations..."
node apps/api/node_modules/prisma/build/index.js migrate deploy --schema apps/api/prisma/schema.prisma
echo "Starting Loadline..."
exec node apps/api/dist/server.js
