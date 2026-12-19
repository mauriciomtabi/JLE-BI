#!/bin/bash
# Decide se a Vercel monta o BI para este commit.
# Saída 0 = pular a montagem; saída 1 = montar.
#
# Regra (horário de Brasília):
# - Mudança de código, prévia de outra branch, atualização sob demanda pelo BI
#   ou dados da Tecnodrill: monta sempre.
# - Commits só de dados (robôs da VM): monta só de segunda a sexta, a cada 2 horas:
#   7h e 19h no commit do SAR (:05); 9h, 11h, 13h, 15h e 17h no commit da Manutenção (:15),
#   que é o último da rodada. Cada montagem publica todos os dados já enviados até ali.
# - Sábado e domingo: dados não são publicados (o botão de atualizar do BI continua valendo).

set -u
C="${1:-HEAD}"
REF="${VERCEL_GIT_COMMIT_REF:-}"
MSG="${VERCEL_GIT_COMMIT_MESSAGE:-$(git log -1 --format=%s $C 2>/dev/null)}"

monta() { echo "Montar: $1"; exit 1; }
pula()  { echo "Pular: $1"; exit 0; }

[ "$REF" != "main" ] && monta "branch $REF"
echo "$MSG" | grep -qi "sob demanda" && monta "atualizacao sob demanda"

ARQS=$(git diff --name-only $C~1 $C 2>/dev/null) || monta "sem historico para comparar"
[ -z "$ARQS" ] && monta "sem arquivos alterados"

echo "$ARQS" | grep -q '^tecnodrill_data\.js$' && monta "dados da Tecnodrill"

# Algum arquivo que não é de dados? Então é código: monta.
if echo "$ARQS" | grep -vqE '^data\.js$|^[A-Za-z0-9_]+_data\.js$|^sw\.js$|^[A-Za-z0-9_]+\.json$|^[A-Za-z0-9_]+\.xlsx$'; then
  monta "mudanca de codigo"
fi

# Hora do commit em Brasília (UTC-3, sem horário de verão)
TS=$(git log -1 --format=%ct $C)
DIA=$(date -u -d "@$((TS - 10800))" +%u)   # 1=seg ... 7=dom
HORA=$((10#$(date -u -d "@$((TS - 10800))" +%H)))

[ "$DIA" -ge 6 ] && pula "fim de semana"

MOD=$(echo "$MSG" | sed -n 's/^data(\([a-z_]*\)).*/\1/p')
case "$HORA" in
  7|19)            [ "$MOD" = "sar" ] && monta "rodada das ${HORA}h" ;;
  9|11|13|15|17)   [ "$MOD" = "manutencao" ] && monta "rodada das ${HORA}h" ;;
esac
pula "fora da rodada (${HORA}h, $MOD)"
