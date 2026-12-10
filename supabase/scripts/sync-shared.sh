#!/bin/sh
# Copies the game data the server trusts into the Edge Function bundle. Run before every deploy.
set -e
cd "$(dirname "$0")/../.."
S=supabase/functions/_shared
cp src/types.ts $S/types.ts
sed "s#'../types'#'./types.ts'#" src/data/targets.ts > $S/targets.ts
sed "s#'../types'#'./types.ts'#" src/data/scoring.ts > $S/scoring.ts
sed -e "s#'../types'#'./types.ts'#" -e "s#'./targets'#'./targets.ts'#" src/data/ranks.ts > $S/ranks.ts
