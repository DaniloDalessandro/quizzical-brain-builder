# Instrucoes para agentes (NexusIA / quizzical-brain-builder)

Leia o `README.md` antes de mudar codigo, abrir PR ou fazer deploy. As secoes que regem o trabalho:

- **Fluxo de trabalho** (`README.md` > "Fluxo de trabalho"): branch a partir do `develop`, PR com CI verde, squash no `develop`, HML automatico.
- **Versionamento e release** (`README.md` > "Versionamento e release"): runbook passo a passo para lancar uma versao em producao. Use `bash scripts/release-info.sh origin/develop` para calcular a versao e as notas.
- **Padrao de commits**: Conventional Commits (`feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `ci`, `build`, `chore`, `revert`).

Regras que nao podem ser quebradas:

1. Nunca `push` direto em `main` ou `develop`; nunca `--force`; nunca reescrever o historico deles.
2. Producao so com pedido explicito do responsavel. Depois do pedido, siga o runbook ate o fim e PARE/reporte em qualquer verificacao que falhar.
3. `develop` → `main` sempre com merge commit (nunca squash/rebase), desligando "delete branch on merge" durante esse merge para nao apagar o `develop`.
4. Tag `vX.Y.Z` so depois do deploy de producao concluir com sucesso; tags publicadas nao sao movidas nem apagadas.
5. Mudancas exclusivas de homologacao ficam atras de `NEXT_PUBLIC_ENV === 'homologation'`.
6. Models Django: incluir os campos de auditoria `criado_em`, `criado_por`, `atualizado_em`, `atualizado_por`.
7. Nao versionar segredos: credenciais e IDs do Dokploy ficam em `infra.md` (local, ignorado pelo git) e nos secrets do GitHub.
