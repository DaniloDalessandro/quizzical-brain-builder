# NexusIA — Simulador de Concursos Públicos com IA

Plataforma completa para preparação em concursos públicos. Envie o edital, a IA lê e monta um simulado realista com questões reais da banca — ou gera questões inéditas no mesmo padrão quando necessário. Convide concorrentes, dispute o ranking e receba análise de desempenho detalhada.

> Credenciais, IDs Dokploy e DSNs completos estão em `infra.md` (arquivo local, não commitado).

---

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui |
| Backend | Django 5, Django REST Framework, Django Channels |
| Auth | JWT em cookies HttpOnly (`access_token` + `refresh_token`) |
| IA | DeepSeek via API — sistema multi-agente + importação de provas |
| Banco de dados | PostgreSQL 16 com pgvector |
| Cache / Channels | Redis 7 (`django-redis`, `channels-redis`) |
| Tasks assíncronas | Celery 5 + Celery Beat |
| WebSocket | Daphne / Django Channels |
| Reverse proxy | Nginx (roteamento por path) + Traefik (TLS, Dokploy) |
| Plataforma | Dokploy + Docker Compose |
| CI/CD | GitHub Actions (ci.yml, deploy-hml.yml, deploy-prod.yml) |
| Registry | GitHub Container Registry (GHCR) |
| Monitoramento | Sentry (backend Django + frontend Next.js) |

---

## Ambientes

| Ambiente | Branch | URL | Rede Docker | Volumes |
|---|---|---|---|---|
| Desenvolvimento | qualquer | localhost | local | postgres_dev_data |
| Homologacao | `develop` | hml.nexusimulator.com | quizzical_hml_net | nexusia_hml_postgres/redis/media |
| Producao | `main` | nexusimulator.com | nexusia_net | postgres_data/redis_data/media_data |

**Regras absolutas:**
- Nenhuma feature vai direto para `main`
- HML valida antes de promover para PROD
- Banco / Redis / volumes / rede de PROD nunca compartilhados com HML
- `makemigrations` nunca roda no servidor

---

## Fluxo de trabalho (em uso e validado em 01/11/2026)

```
feature/xxx  fix/xxx  chore/xxx          (sempre a partir do develop)
      |
      v
  [PR] --> develop     CI: backend lint + testes, frontend lint + tsc + build, docker validate
      |                Merge: SQUASH
      v
  Deploy automatico HML   (deploy-hml.yml)
  build GHCR -> deploy Dokploy (espera terminar) -> smoke tests
      |
      v  HML validado
  [PR] develop --> main   ("release", ver Versionamento e release)
      |                    Merge: MERGE COMMIT (nunca squash)
      v
  Deploy PROD (deploy-prod.yml)
  gate: imagem do 2o pai do merge (HEAD do develop) precisa existir no GHCR
      |
      v
  tag vX.Y.Z + GitHub Release (automatico, job release-tag do deploy-prod.yml)
```

### Desenvolver uma feature / correcao

```bash
git fetch --prune origin && git checkout develop && git pull --ff-only
git checkout -b feature/<assunto>            # ou fix/<assunto>, chore/<assunto>
docker compose -f docker-compose.dev.yml up -d   # front :3000, api :8001
# ... codigo + testes ...
git commit -m "feat(<escopo>): <descricao>"     # Conventional Commits (abaixo)
git push -u origin feature/<assunto>
gh pr create --base develop --fill
gh pr checks <N> --watch                          # esperar CI verde
gh pr merge <N> --squash                          # dispara o deploy de HML
gh run watch $(gh run list --branch develop --workflow deploy-hml.yml --limit 1 --json databaseId -q '.[0].databaseId')
```

Validar em https://hml.nexusimulator.com (faixa amarela "AMBIENTE DE HOMOLOGACAO").
Para ver localmente algo exclusivo de HML: `NEXT_PUBLIC_ENV=homologation` em `front/.env.local` (nao versionado) e reiniciar o container `frontend`.

### Build Once Deploy Many

A cada push no `develop`, o CI (`deploy-hml.yml`) constroi as imagens uma vez e publica no GHCR:

| Imagem | Tag | Uso |
|---|---|---|
| `quizzical-backend` | `sha-<SHA>` | backend (referencia; HML e PROD ainda fazem build do backend no servidor) |
| `quizzical-frontend` | `sha-<SHA>` | frontend de **HML** (`NEXT_PUBLIC_ENV=homologation`) |
| `quizzical-frontend` | `prod-sha-<SHA>` | frontend de **PROD** (`NEXT_PUBLIC_ENV=production`), do mesmo commit |

| Servico | HML | PROD |
|---|---|---|
| Frontend | imagem do GHCR `sha-<SHA>` (`docker-compose.hml-frontend.yml`) | imagem do GHCR `prod-sha-<SHA>` (`docker-compose.frontend.yml`) |
| Backend / daphne / celery | build no servidor (`nexusia-hml-backend:<SHA>`) | build no servidor (`nexusia-backend:latest`) |

> Variaveis `NEXT_PUBLIC_*` sao fixadas no build, por isso ha duas imagens de frontend do mesmo commit. **PROD nunca usa a `sha-<SHA>`**: mostraria o banner de HML e as secoes exclusivas de homologacao. O `deploy-prod.yml` exige a `prod-sha-<SHA>` do HEAD do `develop` lancado e para se ela nao existir.

> Antes, o frontend de PROD era construido no servidor e o Dokploy cancelava o deploy por demora (release v1.5.0, 02/11/2026). Por isso PROD passou a baixar a imagem pronta, como a HML.

> HML e PROD baixam a imagem privada do GHCR pelo registry `ghcr.io` cadastrado no Dokploy (Settings > Registry, token com `read:packages`). Ao renovar o token, atualize la.

### Protecao de branch

O GitHub nao oferece branch protection/rulesets para repositorio **privado no plano gratuito**. Enquanto nao houver GitHub Pro, vale a regra de trabalho:
- nunca fazer push direto em `develop` ou `main` — sempre PR
- so fazer merge com o CI verde

### Tipo de merge por etapa

| PR | Tipo de merge | Por que |
|---|---|---|
| `feature/*`, `fix/*`, `chore/*` → `develop` | **Squash and merge** | um commit limpo por PR no `develop` |
| `develop` → `main` | **Create a merge commit** (nunca squash) | `deploy-prod.yml` usa o 2o pai do merge (HEAD do `develop`) para achar a imagem homologada; squash cria commits "duplicados" e `main`/`develop` divergem |

"Automatically delete head branches" esta **ligado**: o GitHub apaga o branch do PR apos o merge (restauravel pelo botao *Restore branch* no PR). **Excecao:** no PR `develop` → `main` a opcao precisa ser desligada durante o merge, senao o `develop` seria apagado (sem branch protection no plano gratuito). O runbook de release faz isso.

### Padrao de commits (Conventional Commits)

```
<tipo>(<escopo opcional>)[!]: <descricao no imperativo, ate ~72 caracteres>

<corpo opcional: o que mudou e por que>
BREAKING CHANGE: <so se quebrar compatibilidade>
```

| Tipo | Uso | Efeito na versao |
|---|---|---|
| `feat` | funcionalidade nova visivel | MINOR |
| `fix` | correcao de bug | PATCH |
| `perf`, `refactor`, `revert` | desempenho / reestruturacao / reverter | PATCH |
| `docs`, `test`, `ci`, `build`, `chore`, `style` | sem efeito para o usuario | nenhum |
| qualquer tipo com `!` ou `BREAKING CHANGE:` | quebra compatibilidade (API, dados, fluxo) | MAJOR |

Nao usar `bugfix`, `ui`, `infra`, `debug`, `data` — use `fix`, `style`/`feat`, `ci`/`chore`, `chore`, `chore`.
Branches: `feature/<assunto>`, `fix/<assunto>`, `chore/<assunto>`, `docs/<assunto>` (kebab-case, a partir do `develop`).

---

## Versionamento e release

> **Runbook para agentes.** Esta secao e executavel por um agente (Claude Code, etc.) com `git`, `gh` (autenticado com escopos `repo` e `workflow`), `bash` e `curl`.
> Lancar em **producao** so quando o responsavel pedir ("lancar versao", "fazer release", "subir para producao"). A partir do pedido, o agente executa tudo sozinho e **para e reporta** em qualquer verificacao que falhar.

### Versao (SemVer `MAJOR.MINOR.PATCH`)

- Fonte da verdade: `front/package.json` → `version`. O rodape do app mostra so a `version` (ex.: `v1.9.1`).
- Cada release em producao recebe a tag anotada `vX.Y.Z` no **merge commit do `main`** e um **GitHub Release** com as notas.
- A proxima versao e calculada a partir dos commits desde a ultima tag:

```bash
bash scripts/release-info.sh origin/develop
# LAST_TAG=v1.4.0  PACKAGE_VERSION=1.5.0  BUMP=minor  NEXT_VERSION=1.5.0  PACKAGE_OK=true  COMMITS=...
# ---NOTES--- (markdown agrupado: Mudancas incompativeis / Novidades / Correcoes / Melhorias internas)
```

Regras do `BUMP`: `major` se houver `!`/`BREAKING CHANGE`; senao `minor` se houver `feat`; senao `patch` se houver `fix`/`perf`/`refactor`/`revert`; senao `none` (nada a lancar).

### Runbook: lancar uma nova versao

Execute em ordem. `X.Y.Z` = `NEXT_VERSION`. Em qualquer **PARE**, nao continue: reporte o motivo ao responsavel.

**1. Sincronizar**
```bash
git fetch --tags --prune origin
git checkout develop && git pull --ff-only
```

**2. Pre-condicoes** (todas obrigatorias)
```bash
git log --no-merges --oneline origin/develop..origin/main      # deve sair VAZIO (main so tem merges de release); senao: PARE
git diff --quiet origin/develop...origin/main                   # main sem conteudo fora do develop; se falhar: PARE
gh pr list --base main --state open                             # deve estar vazio; senao: PARE
gh run list --branch develop --workflow ci.yml --limit 1 --json conclusion,headSha
gh run list --branch develop --workflow deploy-hml.yml --limit 1 --json conclusion,headSha
#   ambos: conclusion == "success" e headSha == $(git rev-parse origin/develop); senao: PARE
curl -fsS https://hml.nexusimulator.com/api/health/ready/       # {"status": "ok", ...}; senao: PARE
```

**3. Calcular a versao**
```bash
bash scripts/release-info.sh origin/develop
```
- `BUMP=none` → **PARE** (nao ha o que lancar; so `docs`/`ci`/`chore`...). Lancar mesmo assim apenas se o responsavel pedir explicitamente um patch.
- `PACKAGE_OK=true` → va para o passo 5.

**4. Atualizar a versao no `develop`** (so se `PACKAGE_OK=false`)
```bash
git checkout -b chore/release-vX.Y.Z develop
(cd front && npm version X.Y.Z --no-git-tag-version)       # atualiza package.json e package-lock.json
git commit -am "chore(release): vX.Y.Z"
git push -u origin chore/release-vX.Y.Z
gh pr create --base develop --title "chore(release): vX.Y.Z" --body "Atualiza a versao para X.Y.Z."
gh pr checks <N> --watch && gh pr merge <N> --squash
```
Espere o `deploy-hml.yml` desse merge terminar com sucesso e **refaca o passo 2** (o HEAD do `develop` mudou e precisa de imagem homologada).

**5. Abrir o PR de release**
```bash
bash scripts/release-info.sh origin/develop --notes > /tmp/release-notes-vX.Y.Z.md
gh pr create --base main --head develop \
  --title "chore(release): vX.Y.Z" --body-file /tmp/release-notes-vX.Y.Z.md
gh pr checks <N> --watch                                   # CI verde; senao: PARE
```

**6. Fazer o merge (merge commit, protegendo o `develop`)**
```bash
gh repo edit --delete-branch-on-merge=false                # o head deste PR e o develop
gh pr merge <N> --merge                                    # NUNCA --squash / --rebase / --delete-branch
gh repo edit --delete-branch-on-merge
git ls-remote --exit-code origin refs/heads/develop        # develop precisa existir
#   se sumiu: git push origin $(git rev-parse develop):refs/heads/develop  e reporte
```

**7. Acompanhar o deploy de producao**
```bash
gh run watch $(gh run list --branch main --workflow deploy-prod.yml --limit 1 --json databaseId -q '.[0].databaseId') --exit-status
curl -fsS https://nexusimulator.com/api/health/ready/      # {"status": "ok", ...}
```
Se o deploy falhar: **PARE**, nao crie tag; reporte o job/step que falhou (ver Rollback).

**8. Tag e GitHub Release (automatico)**
O job `release-tag` do `deploy-prod.yml` cria o GitHub Release (e a tag `vX.Y.Z`) no merge commit do `main` com as notas (`scripts/tag-release.sh`), depois dos smoke tests de producao. So confira:
```bash
gh release view vX.Y.Z
```
Se o job falhar, o proximo deploy de producao cria a tag que faltou. O release do proprio deploy sempre ganha tag. Ja uma versao antiga que ficou sem tag so ganha depois se os workflows dela forem iguais aos atuais: o GitHub recusa o `GITHUB_TOKEN` quando difere (seria preciso o secret `RELEASE_TOKEN`, PAT com Contents e Workflows = Read and write; decisao atual: nao usar). Nesse caso o job so avisa e segue (caso de v1.9.2 a v1.9.4). Para criar na hora, rode no PC (precisa de `gh` com escrita):
```bash
git fetch origin --tags && git checkout origin/main
bash scripts/tag-release.sh origin/main          # DRY_RUN=true para so ver
```

**9. Conferir e reportar**
- `git log --no-merges --oneline origin/develop..origin/main` → vazio (o `main` ganha so o merge commit do release; isso e esperado).
- Rodape de producao mostra `vX.Y.Z` apos o deploy do frontend.
- Reporte: versao, link do Release, PR, status do deploy de producao.

### Hotfix

Nao ha branch de hotfix separado: `fix/<assunto>` a partir do `develop` → PR (squash) → HML → release **patch** pelo runbook acima.
Emergencia sem passar por HML: `deploy-prod.yml` via *workflow_dispatch* com `force_deploy=true` — so com autorizacao explicita do responsavel.

### O que o agente NAO deve fazer

- lancar em producao sem pedido explicito do responsavel
- `push` direto, `--force`, ou reescrever historico de `main`/`develop`
- mesclar `develop` → `main` com squash/rebase, ou apagar o `develop`
- criar tag antes do deploy de producao concluir com sucesso
- mover/apagar tags ja publicadas (versao errada → lance a proxima)
- usar `force_deploy` sem autorizacao

### App mobile

O app mobile (repositorio `mobile-brain-builder`) tem versionamento proprio (`app.json`: `version` + `android.versionCode`) e nao segue este runbook.

---

## CI/CD — Workflows

| Arquivo | Trigger | O que faz |
|---|---|---|
| `ci.yml` | PR para main/develop + push em feature/** | Lint, tests, docker build validate, security audit |
| `deploy-hml.yml` | Push em `develop` | Build + push GHCR + deploy HML + smoke tests |
| `deploy-prod.yml` | Push em `main` | Valida SHA no GHCR + promove :prod + deploy PROD + smoke tests + tag/Release |

### CI (ci.yml) — jobs

| Job | O que verifica |
|---|---|
| backend-lint | `django-admin check` + `makemigrations --check` |
| backend-tests | pytest (`core.test_settings`) contra Postgres de servico do CI — **bloqueia** |
| frontend-lint | ESLint (`.eslintrc.json`, so erros bloqueiam) + `tsc --noEmit` — **bloqueia** |
| frontend-build | next build completo |
| docker-build | valida Dockerfiles + sintaxe dos compose files |
| security-audit | npm audit + pip-audit (informativo, nao bloqueia) |

### Deploy (deploy-hml.yml / deploy-prod.yml)

Cada job de deploy dispara o Dokploy e **espera o resultado** (`scripts/dokploy-wait.sh`): falha se o deployment terminar em `error`, for `cancelled` sem outro assumir, ou passar de 25 min. Depois rodam os smoke tests.

### Rodar os testes do backend localmente

```bash
docker compose -f docker-compose.dev.yml exec backend sh -c \
  "pip install -q -r requirements-test.txt && \
   DB_HOST=db DB_USER=nexusia DB_PASSWORD=nexusia DB_NAME=nexusia \
   python -m pytest --ds=core.test_settings --nomigrations -q -o addopts=''"
```

`--ds=core.test_settings` e necessario no container: a variavel `DJANGO_SETTINGS_MODULE=core.settings` do compose tem prioridade sobre o `pytest.ini`.

### Versao exibida no app

`front/package.json` (`version`) + SHA curto do build (ex.: `1.5.0 · 4da4666`). A versao e atualizada pelo runbook de [Versionamento e release](#versionamento-e-release).

---

## Arquitetura Docker

### Desenvolvimento (`docker-compose.dev.yml`)

```bash
docker compose -f docker-compose.dev.yml up --build
```

| Serviço | Porta | Descrição |
|---|---|---|
| `backend` | 8001 | Django runserver com hot-reload |
| `frontend` | 3000 | Next.js dev com hot-reload |
| `celery` | - | Worker assíncrono |
| `db` | 5432 | PostgreSQL + pgvector |
| `redis` | 6379 | Cache e job state |

### Producao (`docker-compose.backend.yml` + `docker-compose.frontend.yml`)

```
nexusia_net (bridge)
  ├── db           pgvector/pgvector:pg16   — porta interna 5432
  ├── redis        redis:7-alpine           — porta interna 6379
  ├── backend      nexusia-backend:latest   — porta interna 8000 (gunicorn)
  ├── daphne       nexusia-backend:latest   — porta interna 9000 (WebSocket)
  ├── celery       nexusia-backend:latest   — worker
  ├── celery-beat  nexusia-backend:latest   — scheduler
  ├── nginx        nginx:alpine             — porta 8090:80
  └── frontend     ghcr.io/<owner>/quizzical-frontend:prod-sha-<SHA> — porta interna 3000 (sem build no servidor)
```

`nginx` e `daphne` também conectam à `dokploy-network` para o Traefik provisionar TLS.

### Roteamento nginx

| Path | Destino |
|---|---|
| `/api/` | `backend:8000` (REST) |
| `/ws/` | `daphne:9000` (WebSocket, via Traefik priority 200) |
| `/media/` | volume `media_data` |
| `/monitoring-tunnel` | tunnel Sentry (evita ad blockers) |
| `/` | `frontend:3000` |

### Homologacao (`docker-compose.hml.yml` + `docker-compose.hml-frontend.yml`)

Mesma estrutura do PROD, mas:
- Rede: `quizzical_hml_net` (isolada)
- Volumes: `nexusia_hml_*` (isolados)
- Email: `console backend` (não envia email real)
- `backend` builda a imagem `nexusia-hml-backend:${APP_VERSION}`; `daphne`, `celery`, `celery-beat` reusam essa imagem
- `frontend` usa a imagem do CI `ghcr.io/<owner>/quizzical-frontend:sha-<SHA>` (sem build no servidor)
- nginx de HML resolve `nexus-hml-backend` / `nexus-hml-daphne` (aliases exclusivos na `quizzical_hml_net`, evitam conflito com outros `backend` da `dokploy-network`) e `frontend`
- Contas fixas de teste: a cada deploy, `python manage.py criar_usuarios_teste` cria/atualiza `teste.gratis1@`, `teste.gratis2@`, `teste.pago1@` e `teste.pago2@hml.nexusimulator.com` (participantes, sem CPF; as `pago` com assinatura manual ativa). A senha vem do secret `HML_TEST_USERS_PASSWORD` do GitHub; sem ele, as contas ficam com senha aleatória (sem login). Nenhuma senha fica no código, porque o repositório é público. O comando recusa rodar fora da HML.

### PostgreSQL — trust auth

`postgres/pg_hba.conf` configurado com `trust` para toda a rede Docker interna.
`DB_PASSWORD` deve ser **vazio**. O banco nunca fica exposto externamente.

---

## Inicio Rapido (Desenvolvimento)

```bash
# 1. Clone
git clone https://github.com/DaniloDalessandro/quizzical-brain-builder.git
cd quizzical-brain-builder

# 2. Configure o .env
cp .env.example .env
# Obrigatorio: SECRET_KEY e DEEPSEEK_API_KEY

# 3. Suba todos os servicos
docker compose -f docker-compose.dev.yml up --build

# 4. (Primeiro uso) Crie o superusuario
docker compose -f docker-compose.dev.yml exec backend python manage.py createsuperuser
```

### URLs de acesso (dev)

| URL | Serviço |
|---|---|
| `http://localhost:3000` | Frontend |
| `http://localhost:8001/api/` | Backend API |
| `http://localhost:8001/api/docs/` | Swagger UI |
| `http://localhost:8001/admin/` | Django Admin |

---

## Autenticacao

Login via cookies HttpOnly — nunca expõe tokens no JavaScript:

```
POST /api/accounts/login/          -> Set-Cookie: access_token, refresh_token
POST /api/accounts/logout/         -> blacklist + limpeza de cookies
POST /api/accounts/token/refresh/  -> renova access token silenciosamente
```

Sempre usar `credentials: 'include'` nas chamadas fetch do frontend.

---

## Importacao de questoes em lote

Admin > Perguntas > **Importar questões**. Aceita `.xlsx`, `.csv` (`;`, `,` ou tab; UTF-8 ou o do Excel) e `.json`. Os modelos `.xlsx` e `.json` sao baixados na propria tela.

Colunas: `enunciado | formato | tipo | disciplina | banca | concurso | ano | tags | alternativa_a ... alternativa_e | correta | ativo`. Podem ficar vazias so `ativo` (= SIM) e `alternativa_e`; `tags` separa por `;`.

| Rota (`/api/simulados/questions/importacoes/`) | O que faz |
|---|---|
| `GET modelo/?tipo=xlsx\|json` | Baixa o modelo |
| `POST previa/` | Valida e devolve a previa, sem gravar (`arquivo`, `criar_faltantes`) |
| `POST /` | Valida de novo e grava (`arquivo`, `chave`, `criar_faltantes`, `somente_validas`) |
| `GET /` | Historico (admin ve todas; os demais, so as proprias) |
| `GET {id}/relatorio/` | `.csv` com o resultado de cada linha |
| `POST {id}/desfazer/` | Exclui (soft delete) as questoes, se nenhuma foi respondida ou usada em simulado ou quiz ao vivo |

- **Permissao:** `add_question` em todas as rotas; `criar_faltantes` exige tambem `manage_catalog`. Tipo inexistente e sempre erro.
- **Regras:** `QuestionImportSerializer` herda do serializer do cadastro manual. Regra nova de questao entra em `QuestionCreateSerializer` e vale para os dois.
- **Banca:** achada pelo nome ou pela sigla cadastrada (`FGV`), para nao criar banca repetida.
- **Gravacao:** uma transacao, `bulk_create` e trava no Postgres (uma importacao por vez). A `chave` (UUID gerado pela tela) impede duplicar em clique duplo ou reenvio.
- **`bulk_create` nao dispara signals:** a CAIXA ALTA do `concurso` e aplicada no codigo e a auditoria registra uma linha por importacao, nao por questao.
- **Multipla Escolha:** 4 ou 5 alternativas. Com 4, `alternativa_e` fica vazia (ou a coluna nem existe) e `correta` vai de A a D; no `.json`, a lista tem 4 itens.
- **Verdadeiro / Falso:** alternativas vazias; `correta` A = Verdadeiro, B = Falso.
- **Codigo:** `back/quizzes/importacao_arquivos.py` (leitura), `importacao_questoes.py` (validacao e gravacao), `importacao_views.py` (API) e `front/src/components/admin/ImportarQuestoesDialog.tsx`.

---

## Bancas e perguntas unicas

Regra unica em `back/quizzes/unicidade.py`, usada por tela, API, importacoes e IA, e garantida pelo banco (constraints `question_enunciado_unico` e `banca_nome_unico`, so entre registros nao excluidos):

- **Pergunta:** mesmo enunciado, sem diferenciar maiusculas nem espacos extras (acento conta). O gerador de simulados reaproveita a questao que ja existe; se ela estiver inativa ou tiver outro numero de alternativas, gera outra.
- **Banca:** mesmo nome, sem diferenciar maiusculas, acentos nem espacos extras. A sigla tambem nao se repete no cadastro. Recadastrar uma banca excluida recupera a antiga. Codigo novo que cria banca deve chamar `achar_banca()` antes.
- **Nenhuma pergunta sem banca:** a migracao `0053` deu banca as que nao tinham (INEP para ENEM, a do mesmo concurso e ano quando e uma so, NEXUSAI nas demais); as que tambem nao tinham concurso nem ano ficaram com concurso `NEXUS` e ano 2026 (em Atualidades o ano fica vazio, para questao antiga nao passar por recente). Importacao e gerador com IA usam `banca_nexus()` quando a banca nao e identificada.
- A migracao `0051` uniu as bancas repetidas e mandou para a lixeira as perguntas repetidas (uma linha por item na Auditoria).

---

## Bancas das questoes do simulado

- **Simulado por edital (IA):** as questoes do banco vem da banca do edital e, para o que faltar, da banca Nexus (nome comecando com `NEXUS`). Questao de outra banca ou sem banca nunca entra; o que ainda faltar e gerado pela IA. CESPE e CEBRASPE contam como a mesma banca. Regra em `bancas_do_simulado()` (`back/quizzes/unicidade.py`).
- **Simulado manual:** banca escolhida, banca Nexus ou sem banca.
- **Atualidades:** a IA nao cria questoes dessa disciplina. Vem so do banco, com ano da prova dos ultimos 2 anos, da banca do edital e, para o que faltar, da banca Nexus (outra banca nao entra). Questao sem ano nao entra. Se faltar, o simulado nao e criado e a mensagem diz quantas cadastrar.

---

## Health Checks

| Endpoint | Tipo | O que verifica |
|---|---|---|
| `/api/health/live/` | Liveness | processo vivo |
| `/api/health/ready/` | Readiness | banco + Redis + migrations aplicadas |

```bash
curl https://nexusimulator.com/api/health/ready/
# Resposta OK: {"status":"ok","probe":"readiness"}
# Resposta degradada (503): {"status":"degraded","checks":{"database":"ok","redis":"error",...}}
```

---

## Migrations

**Regras:**
- Migrations rodam automaticamente no startup via `RUN_MIGRATIONS=true` (HML e PROD)
- Se migrate falhar no HML, o container não sobe — bug detectado antes do PROD
- No PROD, falha de migrate não derruba o serviço (gunicorn sobe mesmo assim)
- NUNCA rodar `makemigrations` no servidor
- CI verifica `makemigrations --check --dry-run` em todo PR

**Zero downtime (Expand-Migrate-Contract):**
1. **Expand** — adicionar coluna nova (nullable) sem remover a antiga
2. **Migrate + deploy** — nova versão convive com a coluna antiga
3. **Contract** — remover coluna antiga em PR separado, depois de validado

**Para desabilitar migrations no startup:**
```
RUN_MIGRATIONS=false  # no env do compose via Dokploy
```

---

## Rollback

### Via Dokploy UI (mais rapido)
1. Acessar Dokploy > projeto NexusIA > compose backend
2. "Deployments" > selecionar ultimo deploy OK > "Redeploy"
3. Repetir para o frontend

### Via git revert (pelo fluxo normal)
```bash
git checkout -b fix/revert-<assunto> develop
git revert <SHA-com-problema>             # commit "Revert ..." conta como PATCH
git push -u origin fix/revert-<assunto>
gh pr create --base develop --fill        # squash -> HML -> release patch (runbook)
```
Nao fazer `git push` direto no `main`. Tags ja publicadas nao sao movidas nem apagadas: a correcao sai como a proxima versao (ex.: `v1.5.1`).

As imagens ficam no GHCR por SHA — rollback não requer rebuild.

---

## Variaveis de Ambiente

### Backend

| Variavel | Obrigatorio | Descricao |
|---|---|---|
| `SECRET_KEY` | Sim | Chave secreta Django |
| `DEEPSEEK_API_KEY` | Sim | API IA para questões |
| `DEBUG` | Nao | False em producao |
| `ALLOWED_HOSTS` | Nao | Hosts permitidos (separados por virgula) |
| `DB_NAME/USER/PASSWORD/HOST` | Nao | PostgreSQL (PASSWORD vazio — trust auth) |
| `REDIS_URL` | Nao | redis://redis:6379/0 |
| `CORS_ALLOWED_ORIGINS` | Nao | Origins permitidas (HTTPS em PROD/HML) |
| `CSRF_TRUSTED_ORIGINS` | Nao | Idem CORS |
| `COOKIE_SECURE` | Nao | True em HTTPS |
| `FRONTEND_URL` | Nao | URL do frontend |
| `IMPORTACAO_QUESTOES_MAX_MB` | Nao | Tamanho maximo do arquivo da importacao de questoes (padrao 5) |
| `IMPORTACAO_QUESTOES_MAX_QUESTOES` | Nao | Maximo de questoes por arquivo (padrao 2000) |
| `RUN_MIGRATIONS` | Nao | true/false — controla migrate no startup |
| `APP_VERSION` | Nao | SHA do commit (usado pelo Sentry como release) |
| `SENTRY_DSN` | Nao | DSN Sentry backend |
| `GOOGLE_CLIENT_ID` | Nao | OAuth Google |
| `EMAIL_HOST_PASSWORD` | Nao | Senha SMTP |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Para pagamentos no site | Checkout do Stripe. Sem a chave, o checkout responde 502 |
| `REVENUECAT_API_KEY` | Para pagamentos no app | Chave **secreta** v1 do RevenueCat (`sk_...`). Sem ela, `subscription/verify/` responde 503 |
| `REVENUECAT_WEBHOOK_AUTH` | Para pagamentos no app | Valor exato do header `Authorization` do webhook do RevenueCat |
| `REVENUECAT_ENTITLEMENT` | Nao | Entitlement que libera o plano pago (padrao `pro_access`, igual ao app) |

> **O deploy substitui o env inteiro no Dokploy** (`compose.update`): variavel que nao estiver no `ENV_VARS` do workflow some a cada deploy. Configure sempre como **secret no GitHub** (Settings > Secrets and variables > Actions), nunca so no Dokploy.
>
> | Secret no GitHub | Usado em |
> |---|---|
> | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | PROD (chaves *live*) |
> | `STRIPE_SECRET_KEY_HML`, `STRIPE_WEBHOOK_SECRET_HML` | HML (chaves de *teste*) |
> | `REVENUECAT_API_KEY`, `REVENUECAT_WEBHOOK_AUTH` | PROD e HML |
>
> Use so letras, numeros, `_` e `-` nesses valores (eles vao dentro de um JSON montado no workflow).

### Assinaturas do app (Google Play via RevenueCat)

1. O app identifica o usuario no RevenueCat com o mesmo id do backend (`Purchases.logIn(user.id)`).
2. Depois da compra (ou ao restaurar), o app chama `POST /api/accounts/subscription/verify/`. O backend **nao confia no app**: consulta `GET https://api.revenuecat.com/v1/subscribers/<user.id>` com `REVENUECAT_API_KEY` e grava `Subscription(gateway='google_play')`. O `/me` passa a devolver `has_active_subscription: true`.
3. Renovacao, cancelamento e expiracao chegam pelo webhook `POST /api/accounts/subscription/revenuecat-webhook/`, que reconsulta o RevenueCat antes de mudar qualquer coisa.

Configuracao (uma vez):
- RevenueCat > Project settings > API keys: crie uma **Secret API key (v1)** e salve no GitHub como `REVENUECAT_API_KEY`.
- RevenueCat > Integrations > Webhooks: URL `https://nexusimulator.com/api/accounts/subscription/revenuecat-webhook/`, header `Authorization` com um valor aleatorio; salve o mesmo valor no GitHub como `REVENUECAT_WEBHOOK_AUTH`.
- Rode um deploy (HML/PROD) para as variaveis chegarem ao servidor.

### Frontend

| Variavel | Descricao |
|---|---|
| `NEXT_PUBLIC_API_URL` | **Deve ser vazio** em PROD/HML — usa `/api` relativo (same-origin HTTPS) |
| `NEXT_BACKEND_URL` | `http://backend:8000/api` — DNS interno Docker para SSR |
| `NEXT_PUBLIC_ENV` | `production` / `homologation` — controla HmlBanner e flags |
| `NEXT_PUBLIC_SENTRY_DSN` | DSN Sentry frontend |

---

## Monitoramento (Sentry)

Ativo automaticamente quando `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` estiverem configurados.

| Item | Backend | Frontend |
|---|---|---|
| DSN env var | `SENTRY_DSN` | `NEXT_PUBLIC_SENTRY_DSN` |
| Environment | `SENTRY_ENVIRONMENT` | `NEXT_PUBLIC_ENV` |
| Release | `APP_VERSION` (SHA) | `NEXT_PUBLIC_APP_VERSION` |
| Source maps | - | upload via `SENTRY_AUTH_TOKEN` no build CI |
| Tunnel | - | `/monitoring-tunnel` (evita ad blockers) |

`send_default_pii=False` — cookies e tokens **nunca** são enviados ao Sentry.

---

## Troubleshooting

### Deploy falha no gate do PROD ("imagens nao encontradas")
O SHA sendo deployado em `main` nao passou pelo `develop` primeiro.
Fluxo correto: feature → develop (HML) → main (PROD).
Em emergencia: `workflow_dispatch` com `force_deploy=true`.

### Frontend retorna 502
Backend nao esta healthy. Verificar:
```bash
curl http://82.25.75.110:8090/api/health/live/
# Ver logs em Dokploy > backend > Deployments
```

### WebSocket nao conecta
- Clientes usam `ws://` (nao `wss://`) — Traefik termina TLS antes
- Router `nexus-ws` tem prioridade 200 no entrypoint `web` para evitar redirect HTTPS
- Verificar labels do container `daphne`

### Banco parece vazio apos deploy
Volume Docker pode ter sido recriado com nome diferente.
```bash
docker volume ls | grep postgres
# Identificar volume com dados e restaurar
```

### Migration falhou no startup (PROD)
PROD: gunicorn sobe mesmo assim (seguro). Verificar migration localmente.
HML: container nao sobe — corrigir migration antes de mergear para main.

### Sentry nao recebe eventos
- Verificar `SENTRY_DSN` no env do Dokploy
- `SENTRY_ENVIRONMENT` deve ser `production` ou `homologation`
- Frontend: verificar tunnel `/monitoring-tunnel` no nginx

---

## Estrutura do Projeto

```
quizzical-brain-builder/
├── back/
│   ├── accounts/            # Auth, usuarios, perfis, RBAC
│   ├── agents/              # Sistema multi-agente IA
│   ├── quizzes/             # Simulados, questoes, participacoes
│   └── core/
│       ├── settings.py
│       ├── urls.py
│       ├── health_views.py  # /api/health/live/ e /api/health/ready/
│       └── asgi.py          # Channels + WebSocket
├── front/
│   ├── src/
│   │   ├── app/             # Next.js App Router
│   │   ├── components/
│   │   └── instrumentation.ts  # Sentry server/edge init
│   ├── sentry.client.config.ts
│   ├── sentry.server.config.ts
│   ├── sentry.edge.config.ts
│   └── next.config.mjs      # withSentryConfig wrapper
├── nginx/
│   ├── nginx.conf           # PROD
│   └── nginx.hml.conf       # HML
├── postgres/
│   └── pg_hba.conf          # Trust auth
├── scripts/
│   ├── predeploy-check.sh
│   ├── run-migrations.sh
│   └── smoke-test.sh
├── .github/workflows/
│   ├── ci.yml
│   ├── deploy-hml.yml
│   └── deploy-prod.yml
├── docker-compose.dev.yml
├── docker-compose.backend.yml      # PROD backend
├── docker-compose.frontend.yml     # PROD frontend
├── docker-compose.hml.yml          # HML backend
└── docker-compose.hml-frontend.yml # HML frontend
```
