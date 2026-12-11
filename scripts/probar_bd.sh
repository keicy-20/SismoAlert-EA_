#!/usr/bin/env bash
# Pruebas de la base de datos en un PostgreSQL local o en GitHub Actions (sin tocar Supabase).
# Requiere: psql y la variable PGURL (ej.: postgresql://postgres:postgres@localhost:5432/postgres)
set -euo pipefail
PSQL="psql $PGURL -v ON_ERROR_STOP=1 -q"
mkdir -p reports
$PSQL -f supabase/tests/entorno_local.sql
$PSQL -f supabase/migrations/20261210000000_sismoalert.sql 2>/dev/null
$PSQL -f supabase/seed.sql > /dev/null
$PSQL -f supabase/tests/pruebas_bd.sql | tee reports/pruebas_bd.txt
grep -q "| FALLA" reports/pruebas_bd.txt && { echo "Hay pruebas de base de datos con FALLA"; exit 1; }
# Lo que la app envía a la base (inserciones y cambios reales de src/data/api.ts) con RLS activo
npx tsx scripts/simular_replicacion.ts > /tmp/replica.sql
$PSQL -f supabase/seed.sql > /dev/null
$PSQL -f /tmp/replica.sql 2>&1 | sed 's/^psql:[^ ]* //' | tee reports/replicacion_bd.txt
echo "Base de datos: pruebas aprobadas"
