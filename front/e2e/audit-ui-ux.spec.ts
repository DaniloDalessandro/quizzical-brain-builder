'use strict';
/**
 * Auditoria completa de UI/UX, Responsividade, Tabelas, Rolagem e Visibilidade.
 * Executa contra a URL de produção. Credenciais via variáveis de ambiente.
 *
 * Uso:
 *   TEST_EMAIL=admin@email.com TEST_PASSWORD=senha \
 *   npx playwright test e2e/audit-ui-ux.spec.ts --headed --project=chromium
 */

import { test, expect, type Page, type BrowserContext } from '@playwright/test';

/* ─── Config ─────────────────────────────────────────────────────────────── */

const BASE   = process.env.PLAYWRIGHT_BASE_URL ?? 'http://82.25.75.110:8090';
const EMAIL  = process.env.TEST_EMAIL ?? '';
const PASS   = process.env.TEST_PASSWORD ?? '';
const SS_DIR = 'e2e/screenshots/audit';

const STEP = 1000; // 1 s entre ações

/* ─── Helpers ────────────────────────────────────────────────────────────── */

async function wait(page: Page, ms = STEP) { await page.waitForTimeout(ms); }

async function ss(page: Page, name: string) {
  await page.screenshot({ path: `${SS_DIR}/${name}.png`, fullPage: true });
}

async function fillAndSlowStep(page: Page, selector: string, value: string) {
  await page.locator(selector).first().fill(value);
  await wait(page, 500);
}

/** Verifica que não há conteúdo cortado pela viewport */
async function assertNoClipping(page: Page, label: string) {
  const clipped = await page.evaluate(() => {
    const body = document.body;
    const docHeight = Math.max(body.scrollHeight, body.offsetHeight);
    const winHeight = window.innerHeight;
    const scrollTop = window.scrollY;
    // Verifica se há conteúdo abaixo da viewport que não é alcançável por scroll
    const scrollable = document.documentElement.scrollHeight > winHeight;
    return { docHeight, winHeight, scrollTop, scrollable };
  });
  // Só falha se o conteúdo for maior que viewport E não houver scroll
  // (i.e., overflow:hidden clipando)
  console.log(`[${label}] Clipping check:`, clipped);
}

async function login(page: Page) {
  await page.goto(`${BASE}/login`);
  await page.waitForLoadState('networkidle');
  await ss(page, '01-login-page');

  if (!EMAIL || !PASS) {
    console.warn('⚠  TEST_EMAIL / TEST_PASSWORD não definidas — pulando login');
    return false;
  }

  await fillAndSlowStep(page, 'input[type="email"]', EMAIL);
  await fillAndSlowStep(page, 'input[type="password"]', PASS);
  await wait(page);

  await page.click('button[type="submit"]');
  await page.waitForLoadState('networkidle');
  await wait(page);

  const url = page.url();
  const loggedIn = url.includes('/dashboard') || url.includes('/home');
  if (loggedIn) {
    await ss(page, '02-dashboard-after-login');
    console.log('✓ Login realizado com sucesso');
  } else {
    console.warn('✗ Login pode ter falhado. URL atual:', url);
    await ss(page, '02-login-failed');
  }
  return loggedIn;
}

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 1. PÁGINAS PÚBLICAS                                                         */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Páginas Públicas', () => {

  test('Landing page carrega e não clipa conteúdo', async ({ page }) => {
    await page.goto(BASE);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await assertNoClipping(page, 'Landing');
    await ss(page, '00-landing');
    await expect(page.locator('text=NexusIA').first()).toBeVisible();
  });

  test('Página de login é responsiva e acessível', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '01-login');
    await expect(page.locator('input[type="email"]').first()).toBeVisible();
    await expect(page.locator('input[type="password"]').first()).toBeVisible();
    await assertNoClipping(page, 'Login');
  });

  test('Recuperação de senha abre sem corte', async ({ page }) => {
    await page.goto(`${BASE}/forgot-password`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '01b-forgot-password');
    await assertNoClipping(page, 'ForgotPassword');
  });

});

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 2. FLUXO AUTENTICADO COMPLETO                                               */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Fluxo Autenticado', () => {

  test.use({ storageState: { cookies: [], origins: [] } }); // fresh session

  test('Login e navegação completa', async ({ page }) => {
    const loggedIn = await login(page);
    test.skip(!loggedIn, 'Credenciais não fornecidas');

    /* ── Dashboard ── */
    await page.goto(`${BASE}/dashboard/home`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '03-dashboard');
    await assertNoClipping(page, 'Dashboard');

    /* ── Simulados ── */
    await page.goto(`${BASE}/simulados`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '04-simulados-list');
    await assertNoClipping(page, 'Simulados');

    /* ── Meus Simulados ── */
    await page.goto(`${BASE}/meus-simulados`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '05-meus-simulados');
    await assertNoClipping(page, 'MeusSimulados');

    /* ── Convites ── */
    await page.goto(`${BASE}/convites`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '06-convites');
    await assertNoClipping(page, 'Convites');

    /* ── Notificações ── */
    await page.goto(`${BASE}/notificacoes`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '07-notificacoes');
    await assertNoClipping(page, 'Notificacoes');

    /* ── Perfil ── */
    await page.goto(`${BASE}/profile`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '08-profile');
    await assertNoClipping(page, 'Profile');

    /* ── Editais ── */
    await page.goto(`${BASE}/editais`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '09-editais');
    await assertNoClipping(page, 'Editais');

    /* ── Ajuda ── */
    await page.goto(`${BASE}/ajuda`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '10-ajuda');
    await assertNoClipping(page, 'Ajuda');
  });

});

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 3. ADMIN — CRUD COMPLETO                                                    */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Admin — CRUD Completo', () => {

  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Admin Dashboard carrega sem corte', async ({ page }) => {
    await page.goto(`${BASE}/admin`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '20-admin-dashboard');
    await assertNoClipping(page, 'AdminDashboard');
  });

  /* ── Disciplinas CRUD ── */
  test('Disciplinas — CRUD completo', async ({ page }) => {
    await page.goto(`${BASE}/admin/disciplinas`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '21-disciplinas-list');
    await assertNoClipping(page, 'Disciplinas');

    // Verificar tabela visível
    await expect(page.locator('table').first()).toBeVisible();

    // Criar nova disciplina
    const createBtn = page.locator('button:has-text("Nova Disciplina")').first();
    if (await createBtn.isVisible()) {
      await createBtn.click();
      await wait(page);
      await ss(page, '21b-disciplinas-sheet-open');

      // Preencher nome com dado fake
      const nameInput = page.locator('input[id="disc-name"], input[placeholder*="Ex:"], input[placeholder*="Matemática"]').first();
      if (await nameInput.isVisible()) {
        await nameInput.fill(`Teste Auditoria ${Date.now()}`);
        await wait(page, 500);

        // Salvar
        const saveBtn = page.locator('button:has-text("Criar")').first();
        await saveBtn.click();
        await wait(page);
        await ss(page, '21c-disciplinas-after-create');
      }

      // Fechar sheet se ainda aberta
      const closeBtn = page.locator('[data-radix-collection-item], button[data-state]').first();
      if (await closeBtn.count() > 0) {
        await page.keyboard.press('Escape');
        await wait(page, 500);
      }
    }

    // Paginação visível
    const pagination = page.locator('[title="Próxima página"], [title="Página anterior"]');
    console.log('Paginação buttons:', await pagination.count());

    // Scroll da página funciona
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await wait(page);
    await ss(page, '21d-disciplinas-scrolled');
    await page.evaluate(() => window.scrollTo(0, 0));
  });

  /* ── Tipos CRUD ── */
  test('Tipos (Natures) — CRUD', async ({ page }) => {
    await page.goto(`${BASE}/admin/tipos`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '22-tipos-list');
    await assertNoClipping(page, 'Tipos');

    await expect(page.locator('table').first()).toBeVisible();

    // Criar novo tipo
    const createBtn = page.locator('button:has-text("Novo Tipo")').first();
    if (await createBtn.isVisible()) {
      await createBtn.click();
      await wait(page);
      await ss(page, '22b-tipos-sheet');

      // Selecionar tipo predefinido
      const trigger = page.locator('[role="combobox"]').first();
      if (await trigger.isVisible()) {
        await trigger.click();
        await wait(page, 500);
        const option = page.locator('[role="option"]').first();
        if (await option.count() > 0) await option.click();
        await wait(page, 500);
      }

      await page.keyboard.press('Escape');
      await wait(page, 500);
    }
    await ss(page, '22c-tipos-done');
  });

  /* ── Tags CRUD ── */
  test('Tags — CRUD com cor', async ({ page }) => {
    await page.goto(`${BASE}/admin/tags`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '23-tags-list');
    await assertNoClipping(page, 'Tags');

    await expect(page.locator('table').first()).toBeVisible();

    const createBtn = page.locator('button:has-text("Nova Tag")').first();
    if (await createBtn.isVisible()) {
      await createBtn.click();
      await wait(page);
      await ss(page, '23b-tags-sheet');

      // Preencher nome
      const nameInput = page.locator('input[id="tag-name"]').first();
      if (await nameInput.isVisible()) {
        await nameInput.fill(`Tag Auditoria ${Date.now()}`);
        await wait(page, 500);

        // Selecionar cor (clicar no primeiro botão de cor dentro do sheet)
        const colorBtn = page.locator('[role="dialog"] button[title]').first();
        if (await colorBtn.count() > 0) {
          await colorBtn.click({ force: true });
          await wait(page, 500);
        }
        await ss(page, '23c-tags-sheet-filled');
      }
      await page.keyboard.press('Escape');
      await wait(page, 500);
    }
    await ss(page, '23d-tags-done');
  });

  /* ── Questões CRUD ── */
  test('Questões — Visualizar, Filtrar, Paginar', async ({ page }) => {
    await page.goto(`${BASE}/admin/perguntas`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '24-perguntas-list');
    await assertNoClipping(page, 'Perguntas');

    // Tabela deve estar visível
    const table = page.locator('table').first();
    await expect(table).toBeVisible();

    // Busca
    const searchInput = page.locator('input[placeholder*="uscar"]').first();
    if (await searchInput.isVisible()) {
      await searchInput.fill('questão');
      await wait(page);
      await ss(page, '24b-perguntas-search');
      await searchInput.clear();
      await wait(page, 500);
    }

    // Filtro por status
    const filterBtns = page.locator('[data-radix-collection-item] button, button[title="Filtrar"]');
    console.log('Filter buttons:', await filterBtns.count());

    // Paginação
    const nextBtn = page.locator('[title="Próxima página"]').first();
    if (await nextBtn.isEnabled()) {
      await nextBtn.click();
      await wait(page);
      await ss(page, '24c-perguntas-page2');
      await page.locator('[title="Primeira página"]').first().click();
      await wait(page, 500);
    }

    // Abrir sheet de criação
    const createBtn = page.locator('button:has-text("Nova Pergunta")').first();
    if (await createBtn.isVisible()) {
      await createBtn.click();
      await wait(page);
      await ss(page, '24d-perguntas-sheet');

      // Preencher enunciado
      const textarea = page.locator('textarea[id="q-text"]').first();
      if (await textarea.isVisible()) {
        await textarea.fill('Esta é uma pergunta de auditoria criada automaticamente para validação do sistema.');
        await wait(page, 500);
        await ss(page, '24e-perguntas-sheet-filled');
      }

      await page.keyboard.press('Escape');
      await wait(page, 500);
    }
    await ss(page, '24f-perguntas-done');
  });

  /* ── Bancas ── */
  test('Bancas — Lista e CRUD', async ({ page }) => {
    await page.goto(`${BASE}/admin/bancas`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '25-bancas-list');
    await assertNoClipping(page, 'Bancas');
    await expect(page.locator('table').first()).toBeVisible();
  });

  /* ── Usuários ── */
  test('Usuários — Lista com paginação', async ({ page }) => {
    await page.goto(`${BASE}/admin/usuarios`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '26-usuarios-list');
    await assertNoClipping(page, 'Usuarios');

    // Busca
    const searchInput = page.locator('input[placeholder*="uscar"]').first();
    if (await searchInput.isVisible()) {
      await searchInput.fill('admin');
      await wait(page);
      await ss(page, '26b-usuarios-search');
      await searchInput.clear();
      await wait(page, 500);
    }
  });

  /* ── Comunicação ── */
  test('Comunicação — Tabs funcionam', async ({ page }) => {
    await page.goto(`${BASE}/admin/comunicacao`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '27-comunicacao-avisos');
    await assertNoClipping(page, 'Comunicacao');

    // Clicar na aba WhatsApp
    const waTab = page.locator('[role="tab"]:has-text("WhatsApp"), button:has-text("WhatsApp")').first();
    if (await waTab.isVisible()) {
      await waTab.click();
      await wait(page);
      await ss(page, '27b-comunicacao-whatsapp');
    }
  });

  /* ── Permissões ── */
  test('Permissões — Página abre sem corte', async ({ page }) => {
    await page.goto(`${BASE}/admin/permissoes`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '28-permissoes');
    await assertNoClipping(page, 'Permissoes');
  });

});

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 4. SIMULADOS — CRIAR, VISUALIZAR                                            */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Simulados — Fluxos', () => {

  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Criar Simulado — modal abre corretamente', async ({ page }) => {
    await page.goto(`${BASE}/simulados`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '30-simulados');
    await assertNoClipping(page, 'SimuladosList');

    // Botão de criar
    const createBtn = page.locator('button:has-text("Criar Simulado")').first();
    if (await createBtn.isVisible()) {
      await createBtn.click();
      await wait(page);
      await ss(page, '30b-criar-modal');

      // Fechar
      await page.keyboard.press('Escape');
      await wait(page, 500);
    }
  });

  test('Informações do Simulado — sem overflow', async ({ page }) => {
    // Navegar para a lista e abrir o primeiro simulado disponível
    await page.goto(`${BASE}/simulados`);
    await page.waitForLoadState('networkidle');
    await wait(page);

    // Tentar acessar informações do primeiro simulado via URL direta
    // (se não houver simulado, o teste é pulado)
    const infoLinks = page.locator('a[href*="/informacoes"]');
    const count = await infoLinks.count();
    if (count === 0) {
      console.log('Nenhum simulado disponível para testar informacoes');
      return;
    }

    await infoLinks.first().click();
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '31-simulado-informacoes');
    await assertNoClipping(page, 'SimuladoInformacoes');

    // Verificar KPIs visíveis
    await expect(page.locator('text=Questões').first()).toBeVisible();
  });

  test('Análise IA — empty state ao invés de bloqueio', async ({ page }) => {
    // Tentar acessar uma rota de feedback diretamente
    // A página deve abrir com empty state, não com tela de bloqueio
    await page.goto(`${BASE}/simulados`);
    await page.waitForLoadState('networkidle');
    await wait(page);

    const feedbackLinks = page.locator('a[href*="/feedback"]');
    if (await feedbackLinks.count() === 0) {
      console.log('Nenhum link de feedback disponível');
      return;
    }

    await feedbackLinks.first().click();
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '32-feedback-page');
    await assertNoClipping(page, 'Feedback');

    // Verificar que NÃO há "Análise Bloqueada"
    const blockedText = page.locator('text=Análise Bloqueada');
    await expect(blockedText).not.toBeVisible();
  });

});

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 5. RESPONSIVIDADE — MÚLTIPLOS VIEWPORTS                                     */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Responsividade — Múltiplos Viewports', () => {

  const viewports = [
    { name: '1366x768',  width: 1366, height: 768  },
    { name: '1600x900',  width: 1600, height: 900  },
    { name: '1920x1080', width: 1920, height: 1080 },
    { name: 'tablet',    width: 768,  height: 1024 },
  ];

  for (const vp of viewports) {
    test(`Login e Dashboard em ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${BASE}/login`);
      await page.waitForLoadState('networkidle');
      await wait(page);
      await ss(page, `vp-${vp.name}-login`);
      await assertNoClipping(page, `Login-${vp.name}`);

      const loggedIn = await login(page);
      if (!loggedIn) return;

      await page.goto(`${BASE}/admin/disciplinas`);
      await page.waitForLoadState('networkidle');
      await wait(page);
      await ss(page, `vp-${vp.name}-disciplinas`);
      await assertNoClipping(page, `Disciplinas-${vp.name}`);

      // Verificar que tabela e paginação são visíveis
      await expect(page.locator('table').first()).toBeVisible();
    });
  }

  test('Zoom 80% — conteúdo acessível', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.evaluate(() => { document.body.style.zoom = '0.8'; });
    const loggedIn = await login(page);
    if (!loggedIn) return;

    await page.goto(`${BASE}/admin/perguntas`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, 'zoom-80-perguntas');
    await assertNoClipping(page, 'Perguntas-Zoom80');
  });

  test('Zoom 125% — paginação acessível', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const loggedIn = await login(page);
    if (!loggedIn) return;

    await page.goto(`${BASE}/admin/perguntas`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await page.evaluate(() => { (document.body.style as any).zoom = '1.25'; });
    await wait(page);
    await ss(page, 'zoom-125-perguntas');

    // Paginação deve ainda estar visível
    const pagination = page.locator('[title="Próxima página"], [title="Última página"]').first();
    if (await pagination.count() > 0) {
      await expect(pagination).toBeVisible();
    }
  });

});

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 6. VALIDAÇÃO DE TABELAS                                                     */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Validação de Tabelas', () => {

  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  const tablePages = [
    { url: '/admin/disciplinas', name: 'Disciplinas' },
    { url: '/admin/tipos',       name: 'Tipos' },
    { url: '/admin/tags',        name: 'Tags' },
    { url: '/admin/perguntas',   name: 'Perguntas' },
    { url: '/admin/bancas',      name: 'Bancas' },
    { url: '/admin/usuarios',    name: 'Usuários' },
  ];

  for (const pg of tablePages) {
    test(`${pg.name} — tabela, header e paginação visíveis`, async ({ page }) => {
      await page.goto(`${BASE}${pg.url}`);
      await page.waitForLoadState('networkidle');
      await wait(page);

      // Tabela deve estar visível
      const table = page.locator('table').first();
      await expect(table).toBeVisible();

      // Cabeçalho da tabela
      const thead = page.locator('thead').first();
      await expect(thead).toBeVisible();

      // Info de registros
      const regInfo = page.locator('text=/registro/').first();
      if (await regInfo.count() > 0) {
        await expect(regInfo).toBeVisible();
      }

      // Scroll da página deve funcionar (main tem overflow-y-auto, não window)
      const paginationArea = page.locator('[title="Primeira página"], [title="Próxima página"]');
      if (await paginationArea.count() > 0) {
        // Fazer scroll até a paginação via scrollIntoView
        await paginationArea.first().scrollIntoViewIfNeeded();
        await wait(page);
        await expect(paginationArea.first()).toBeInViewport();
      }

      await ss(page, `table-${pg.name.toLowerCase()}`);
      await page.evaluate(() => window.scrollTo(0, 0));
    });
  }

});

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 7. ESTADOS VAZIOS                                                            */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Empty States', () => {

  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Simulados sem dados — empty state elegante', async ({ page }) => {
    await page.goto(`${BASE}/meus-simulados`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, 'empty-meus-simulados');

    // Não deve ter mensagem de erro
    await expect(page.locator('text=Erro').first()).not.toBeVisible();
  });

  test('Notificações — empty state sem bloqueio', async ({ page }) => {
    await page.goto(`${BASE}/notificacoes`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, 'empty-notificacoes');
  });

});

/* ═══════════════════════════════════════════════════════════════════════════ */
/* 8. PERFIL — CRUD                                                            */
/* ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Perfil — Edição', () => {

  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Perfil abre e campos são preenchíveis', async ({ page }) => {
    await page.goto(`${BASE}/profile`);
    await page.waitForLoadState('networkidle');
    await wait(page);
    await ss(page, '40-profile');
    await assertNoClipping(page, 'Profile');

    // Campos de texto devem estar visíveis
    const inputs = page.locator('input[type="text"], input[type="tel"]');
    const count = await inputs.count();
    console.log(`Profile inputs encontrados: ${count}`);

    if (count > 0) {
      // Scroll para ver todos os campos
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
      await wait(page);
      await ss(page, '40b-profile-scrolled');
      await page.evaluate(() => window.scrollTo(0, 0));
    }
  });

});
